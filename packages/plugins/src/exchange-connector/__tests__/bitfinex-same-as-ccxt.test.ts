// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for Bitfinex.
 *
 * What the app ran until this one is the answer key: same order, and what
 * leaves is compared field by field. Where the two differ on purpose it says so
 * here, with the reason.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  bitfinexMarketConnectorManifest,
  createBitfinexMarketConnectorPlugin,
} from '../bitfinex'
import { bitfinexCcxtVenue } from '../../ccxt-connector/venues/bitfinex'
import {
  BITFINEX_ACCOUNT,
  bitfinexRow,
  bitfinexTook,
  fakeBitfinex,
} from '../../test-utils/fake-bitfinex'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'
const PAIR = 'BTC-USDT'

type Said = Record<string, any>

const net = fakeBitfinex({
  '/auth/w/order/submit': () => bitfinexTook('on-req', [bitfinexRow()]),
  '/auth/w/order/cancel': () => bitfinexTook('oc-req', bitfinexRow()),
})
let plugin: PluginInstance

beforeAll(async () => {
  plugin = createBitfinexMarketConnectorPlugin(
    bitfinexMarketConnectorManifest,
    {
      network: net.network,
      storage: { read: async () => null, write: async () => {} },
    },
  )
  for (const mode of ['live', 'paper'] as const) {
    const account = { ...BITFINEX_ACCOUNT, credentialId: mode, mode }
    await plugin.initialize?.(account)
  }
})
afterAll(() => plugin.destroy?.())

async function ours(
  params: Said,
  mode: 'live' | 'paper' = 'live',
): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const market = 'bitfinex'
  const result = await plugin.execute({
    capability: 'trading:orders',
    params: {
      action: 'place',
      market,
      pair: PAIR,
      credentialId: mode,
      mode,
      tgtCcy: 'base_ccy',
      clientOrderId: OWN_ID,
      ...params,
    },
    context: { pair: PAIR, market, timeframe: '1m', mode, country: 'CL' },
  })
  expect(result).toMatchObject({ success: true })
  return [...net.sent]
}

const limit = { side: 'buy', type: 'limit', size: '0.02', price: '59000' }
const market = { side: 'buy', type: 'market', size: '0.02' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }
const rise = { triggerPrice: '61000', triggerType: 'sl' }

const CASES: Array<[name: string, order: Said]> = [
  ['a limit', limit],
  ['a purchase in coins', market],
  ['a sale in coins', { ...market, side: 'sell' }],
  ['a stop at market', { ...market, side: 'sell', trigger: stop }],
  [
    'a stop at a limit',
    { ...limit, side: 'sell', price: '54900', trigger: stop },
  ],
  ['a target at market', { ...market, side: 'sell', trigger: target }],
  ['a purchase behind a price', { ...limit, price: '61100', trigger: rise }],
]

/**
 * What ccxt sends, as we mean it: with a number of ours. It gives the order
 * none, and without one nobody can look up an order whose answer got lost.
 */
const meant = (theirs: Said): Said => ({ ...theirs, cid: expect.any(Number) })

describe('a real order', () => {
  it.each(CASES)('%s', async (_name, order) => {
    const [sent, ...more] = await ours(order)
    expect(more).toEqual([])
    const { sent: theirs } = await placeOnWire(bitfinexCcxtVenue, {
      tgtCcy: 'base_ccy',
      clientOrderId: OWN_ID,
      mode: 'live',
      ...order,
    })
    const [key, ...others] = theirs
    expect(others).toEqual([])
    expect([sent.host, sent.path]).toEqual([key.host, key.path])
    expect(sent.body).toEqual(meant(key.body))
  })

  it('has the same number of ours each time, and says nothing of us', async () => {
    const [first] = await ours(limit)
    const [second] = await ours(limit)
    expect(first.body['cid']).toBe(second.body['cid'])
    expect(first.body['meta']).toBeUndefined()
  })
})

describe('a target with a limit below it', () => {
  it('waits at the target, where ccxt sold at the limit', async () => {
    const order = { ...limit, side: 'sell', price: '69000', trigger: target }
    const [sent] = await ours(order)
    expect(sent.body).toMatchObject({ type: 'EXCHANGE LIMIT', price: '70000' })
    const { sent: theirs } = await placeOnWire(bitfinexCcxtVenue, {
      tgtCcy: 'base_ccy',
      mode: 'live',
      ...order,
    } as Partial<OrderParams> & { mode: 'live' })
    expect(theirs[0].body['price']).toBe('69000')
  })
})

describe('on paper', () => {
  it.each(CASES)('%s is the same order on another pair', async (_, order) => {
    const [real] = await ours(order)
    const [paper, ...more] = await ours(order, 'paper')
    expect(more).toEqual([])
    expect(paper.host).toBe(real.host)
    expect(paper.body).toEqual({ ...real.body, symbol: 'tTESTBTC:TESTUSDT' })
  })
})

describe('a cancel', () => {
  it('of an order', async () => {
    const [sent, ...more] = await ours({ action: 'cancel', orderId: '77' })
    expect(more).toEqual([])
    const { sent: key } = await cancelOnWire(bitfinexCcxtVenue, '77')
    expect(key[0].path).toBe(sent.path)
    expect(sent.body).toEqual({ id: 77 })
    expect(Number(key[0].body['id'])).toBe(77)
  })
})
