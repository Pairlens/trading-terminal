// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for MEXC.
 *
 * What the app ran until this one is the answer key: same order, and what
 * leaves is compared field by field. Where the two differ on purpose it says so
 * here, with the reason.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createMexcMarketConnectorPlugin,
  mexcMarketConnectorManifest,
} from '../mexc'
import { mexcCcxtVenue } from '../../ccxt-connector/venues/mexc'
import { MEXC_ACCOUNT, fakeMexc, mexcTook } from '../../test-utils/fake-mexc'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'
const PAIR = 'BTC-USDT'

type Mode = 'live' | 'paper'
type Said = Record<string, any>

const net = fakeMexc({ '/order': mexcTook('C02__77'), '/order/test': {} })
let plugin: PluginInstance

beforeAll(async () => {
  plugin = createMexcMarketConnectorPlugin(mexcMarketConnectorManifest, {
    network: net.network,
    storage: { read: async () => null, write: async () => {} },
  })
  for (const mode of ['live', 'paper']) {
    await plugin.initialize?.({ ...MEXC_ACCOUNT, credentialId: mode, mode })
  }
})
afterAll(() => plugin.destroy?.())

async function ours(mode: Mode, params: Said): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const market = 'mexc'
  const result = await plugin.execute({
    capability: 'trading:orders',
    params: {
      action: 'place',
      market,
      pair: PAIR,
      credentialId: mode,
      mode,
      ...params,
    },
    context: { pair: PAIR, market, timeframe: '1m', mode, country: 'CL' },
  })
  expect(result).toMatchObject({ success: true })
  return [...net.sent]
}

const theirs = async (order: Partial<OrderParams> & { mode: Mode }) =>
  (await placeOnWire(mexcCcxtVenue, order)).sent

const limit = { side: 'buy', type: 'limit', size: '0.02', price: '59000' }
const market = { side: 'buy', type: 'market', size: '0.02' }

const CASES: Array<[name: string, order: Said]> = [
  ['a limit', limit],
  ['a sale at a limit', { ...limit, side: 'sell', price: '61000' }],
  ['a purchase in coins', market],
  ['a purchase for money', { ...market, size: '250', tgtCcy: 'quote_ccy' }],
  ['a sale in coins', { ...market, side: 'sell' }],
]

/** When it was asked, how long it may take and its signature are its own. */
const orderIn = ({ body }: WireMessage): Said => {
  const { timestamp, recvWindow, signature, ...order } = body as Said
  expect(Number(timestamp)).toBeGreaterThan(0)
  expect(Number(recvWindow)).toBe(5000)
  expect(signature).toMatch(/^[0-9a-f]{64}$/)
  return order
}

describe.each(['live', 'paper'] as const)('%s', (mode) => {
  it.each(CASES)('%s', async (name, order) => {
    const asked = { tgtCcy: 'base_ccy', clientOrderId: OWN_ID, ...order }
    const [sent, ...more] = await ours(mode, asked)
    expect(more).toEqual([])
    // The old connector had no paper there, so both are held next to a live one.
    const [key, ...others] = await theirs({
      ...asked,
      mode: 'live',
    } as Partial<OrderParams> & {
      mode: Mode
    })
    expect(others).toEqual([])
    const theirOrder = orderIn(key)
    if (name === 'a purchase in coins') {
      // MEXC's manual says what a market order does that buys for money, and
      // nothing about one that buys coins. Ours asks for the coins at any price
      // up to 5% above the market, and what is not there at once is not bought.
      expect(theirOrder).toMatchObject({ type: 'MARKET', quantity: '0.02' })
      Object.assign(theirOrder, { type: 'IMMEDIATE_OR_CANCEL', price: '63000' })
    }
    expect(orderIn(sent)).toEqual(theirOrder)
    expect([sent.via, sent.host, key.path]).toEqual([
      'rest',
      'api.mexc.com',
      '/api/v3/order',
    ])
    expect(sent.path).toBe(
      mode === 'live' ? '/api/v3/order' : '/api/v3/order/test',
    )
  })
})

it('a cancel', async () => {
  const [sent, ...more] = await ours('live', {
    action: 'cancel',
    orderId: 'C02__77',
  })
  expect(more).toEqual([])
  const { sent: key } = await cancelOnWire(mexcCcxtVenue, 'C02__77')
  expect(key).toHaveLength(1)
  const read = (message: WireMessage) => [
    message.host,
    message.path,
    orderIn(message),
  ]
  expect(read(sent)).toEqual(read(key[0]))
})
