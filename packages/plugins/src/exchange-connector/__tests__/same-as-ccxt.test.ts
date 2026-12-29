// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, down to the signature.
 *
 * Ccxt has placed orders on this exchange for years, so it is the answer key:
 * same key, same moment, same request. What it adds for itself (its own address
 * as the one who referred and built the order, for a share of the fee) is not
 * asked of it here, and the last test checks that ours has no such thing.
 */

import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createHyperliquidMarketConnectorPlugin,
  hyperliquidMarketConnectorManifest,
} from '../hyperliquid'
import {
  HYPERLIQUID_ACCOUNT,
  fakeHyperliquid,
} from '../../test-utils/fake-hyperliquid'
import type { PluginInstance } from '@pairlens/plugin-system/types'

const PAIR = 'BTC-USDC-USDC'
const SYMBOL = 'BTC/USDC:USDC'
const OWN_ID = `0x${'ab'.repeat(16)}`

const net = fakeHyperliquid({
  order: {
    status: 'ok',
    response: { type: 'order', data: { statuses: [{ resting: { oid: 1 } }] } },
  },
  cancel: {
    status: 'ok',
    response: { type: 'cancel', data: { statuses: ['success'] } },
  },
})
let plugin: PluginInstance
let ccxt: Record<string, any>
let theirs: any

beforeAll(async () => {
  plugin = createHyperliquidMarketConnectorPlugin(
    hyperliquidMarketConnectorManifest,
    {
      network: net.network,
      storage: { read: async () => null, write: async () => {} },
    },
  )
  for (const mode of ['live', 'paper']) {
    await plugin.initialize?.({
      ...HYPERLIQUID_ACCOUNT,
      credentialId: mode,
      mode,
      country: 'ES',
    })
  }

  const { default: Hyperliquid } = await import('ccxt/hyperliquid.js')
  ccxt = new Hyperliquid({
    walletAddress: HYPERLIQUID_ACCOUNT.apiKey,
    privateKey: HYPERLIQUID_ACCOUNT.apiSecret,
  })
  ccxt['setMarkets']([
    ccxt['safeMarketStructure']({
      id: '0',
      baseId: '0',
      symbol: SYMBOL,
      base: 'BTC',
      quote: 'USDC',
      settle: 'USDC',
      type: 'swap',
      swap: true,
      contract: true,
      linear: true,
      contractSize: 1,
      precision: { amount: 0.00001, price: 0.1 },
    }),
  ])
  // This is where it signs itself up as referrer and builder.
  ccxt['initializeClient'] = async () => {}
  ccxt['privatePostExchange'] = async (request: unknown) => {
    theirs = request
    throw new Error('read, not sent')
  }
})
afterAll(() => plugin.destroy?.())

/** What we send, and what ccxt sends at the same moment. */
async function both(
  mode: 'live' | 'paper',
  ours: Record<string, unknown>,
  ask: () => Promise<unknown>,
) {
  net.sent.length = 0
  const result = await plugin.execute({
    capability: 'trading:orders',
    params: {
      action: 'place',
      market: 'hyperliquid',
      pair: PAIR,
      tgtCcy: 'contracts',
      clientOrderId: OWN_ID,
      ...ours,
      credentialId: mode,
      mode,
    },
    context: {
      pair: PAIR,
      market: 'hyperliquid',
      timeframe: '1m',
      mode,
      country: 'ES',
    },
  })
  expect(result).toMatchObject({ success: true })
  const sent = net.sent.at(-1)?.body as any
  ccxt['options'].sandboxMode = mode === 'paper'
  ccxt['incrementingNonce'] = () => sent.nonce
  theirs = undefined
  await ask().catch(() => {})
  return { sent, theirs }
}

const place = (
  type: string,
  side: string,
  price: number,
  params: object = {},
) =>
  ccxt['createOrder'](SYMBOL, type, side, 0.01, price, {
    clientOrderId: OWN_ID,
    ...params,
  })

/** A number may begin with zeros. Ccxt leaves them out, and both are read. */
const signed = ({ signature: { r, s, v }, ...rest }: any) => ({
  ...rest,
  signature: { r: BigInt(r), s: BigInt(s), v },
})

/** Rows of one order, without the id each of them has. */
const rows = ({ action }: any) =>
  action.orders.map(({ c: _, ...row }: any) => row)

describe.each(['live', 'paper'] as const)('%s', (mode) => {
  const orders: Array<
    [string, Record<string, unknown>, () => Promise<unknown>]
  > = [
    [
      'a limit order',
      { side: 'buy', type: 'limit', size: '0.01', price: '59000' },
      () => place('limit', 'buy', 59000),
    ],
    [
      'one with a digit too many on both sides',
      { side: 'sell', type: 'limit', size: '0.01', price: '61000.4' },
      // Ccxt rounds to the nearest, we never sell for less than was asked.
      () => place('limit', 'sell', 61001),
    ],
    [
      'a market order',
      { side: 'buy', type: 'market', size: '0.01' },
      () => place('market', 'buy', 60000),
    ],
    [
      'one that closes',
      { side: 'sell', type: 'market', size: '0.01', reduceOnly: true },
      () => place('market', 'sell', 60000, { reduceOnly: true }),
    ],
    [
      'a stop',
      {
        side: 'sell',
        type: 'market',
        size: '0.01',
        reduceOnly: true,
        trigger: { triggerPrice: '55000', triggerType: 'sl' },
      },
      () =>
        place('market', 'sell', 55000, {
          stopLossPrice: 55000,
          reduceOnly: true,
          slippage: '0.1',
        }),
    ],
    [
      'a target at a limit',
      {
        side: 'sell',
        type: 'limit',
        size: '0.01',
        price: '69000',
        reduceOnly: true,
        trigger: { triggerPrice: '70000', triggerType: 'tp' },
      },
      () =>
        place('limit', 'sell', 69000, {
          takeProfitPrice: 70000,
          reduceOnly: true,
        }),
    ],
  ]
  for (const [name, ours, ask] of orders) {
    it(`${name} is the same request`, async () => {
      const { sent, theirs: want } = await both(mode, ours, ask)
      expect(want).toBeDefined()
      expect(signed(sent)).toEqual(signed(want))
      // `toEqual` does not mind the order of fields, and a signature does.
      expect(JSON.stringify(sent.action)).toBe(JSON.stringify(want.action))
    })
  }

  it('an order with both exits has the same rows, signed as ccxt would', async () => {
    const { sent, theirs: want } = await both(
      mode,
      {
        side: 'buy',
        type: 'limit',
        size: '0.01',
        price: '59000',
        exits: { stopPrice: '55000', targetPrice: '70000' },
      },
      () =>
        place('limit', 'buy', 59000, {
          stopLoss: { triggerPrice: 55000, type: 'market' },
          takeProfit: { triggerPrice: 70000, type: 'market' },
          slippage: '0.1',
        }),
    )
    expect(rows(sent)).toEqual(rows(want))
    expect(sent.action.grouping).toBe(want.action.grouping)
    // Ccxt gives all three the same id. Ours has one, on the order itself.
    expect(sent.action.orders.map(({ c }: any) => c)).toEqual([
      OWN_ID,
      undefined,
      undefined,
    ])
    const signature = ccxt['signL1Action'](sent.action, sent.nonce)
    expect(signed(sent)).toEqual(signed({ ...sent, signature }))
  })

  it('a cancel is the same request', async () => {
    const { sent, theirs: want } = await both(
      mode,
      { action: 'cancel', orderId: '77' },
      () => ccxt['cancelOrder']('77', SYMBOL),
    )
    expect(signed(sent)).toEqual(signed(want))
  })

  it('carries nobody to pay', () => {
    const all = JSON.stringify(net.sent)
    expect(all).not.toContain('builder')
    expect(all.toLowerCase()).not.toContain('6530512a6c89c7cf')
  })
})
