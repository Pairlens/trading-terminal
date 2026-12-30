// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for HTX.
 *
 * What the app ran until this one is the answer key: same order, and what
 * leaves is compared field by field. Where the two differ on purpose it says so
 * here, with the reason. Only real accounts, because HTX had no practice site
 * when the old one was written. What a practice order looks like is held down in
 * `packages/exchange-connectors/src/__tests__/htx-orders.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createHtxMarketConnectorPlugin,
  htxMarketConnectorManifest,
} from '../htx'
import { htxCcxtVenue } from '../../ccxt-connector/venues/htx'
import {
  HTX_ACCOUNT,
  fakeHtx,
  htxSays,
  htxSays2,
} from '../../test-utils/fake-htx'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'
const PAIR = 'BTC-USDT'

type Said = Record<string, any>

const STOPPED = { accepted: [OWN_ID], rejected: [] }
const net = fakeHtx({
  '/v1/order/orders/place': htxSays('77'),
  '/v2/algo-orders': htxSays2({ clientOrderId: OWN_ID }),
  '/v1/order/orders/77/submitcancel': htxSays('77'),
  '/v2/algo-orders/cancellation': htxSays2(STOPPED),
})
let plugin: PluginInstance

beforeAll(async () => {
  plugin = createHtxMarketConnectorPlugin(htxMarketConnectorManifest, {
    network: net.network,
    storage: { read: async () => null, write: async () => {} },
  })
  const account = { ...HTX_ACCOUNT, credentialId: 'live', mode: 'live' }
  await plugin.initialize?.(account)
})
afterAll(() => plugin.destroy?.())

async function ours(params: Said): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const market = 'htx'
  const mode = 'live'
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

const limit = { side: 'buy', type: 'limit', size: '0.02', price: '59000' }
const market = { side: 'buy', type: 'market', size: '0.02' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }
const rise = { triggerPrice: '61000', triggerType: 'sl' }

const CASES: Array<[name: string, order: Said]> = [
  ['a limit', limit],
  ['a purchase in coins', market],
  ['a purchase for money', { ...market, size: '250', tgtCcy: 'quote_ccy' }],
  ['a sale in coins', { ...market, side: 'sell' }],
  ['a stop at market', { ...market, side: 'sell', trigger: stop }],
  [
    'a stop at a limit',
    { ...limit, side: 'sell', price: '54900', trigger: stop },
  ],
  ['a target at market', { ...market, side: 'sell', trigger: target }],
  [
    'a target at a limit',
    { ...limit, side: 'sell', price: '69000', trigger: target },
  ],
  ['a purchase behind a price', { ...limit, price: '61100', trigger: rise }],
  ['a purchase in coins behind a price', { ...market, trigger: rise }],
]

/** An order without what signs it, which is in its address. */
const unsigned = ({
  AccessKeyId: _key,
  Signature: _signature,
  SignatureMethod: _method,
  SignatureVersion: _version,
  Timestamp: _at,
  ...order
}: Said): Said => order

/**
 * What ccxt sends, as we mean it.
 *
 * HTX buys at market for money only, so ccxt sends what the coins cost by the
 * last price, and the account gets a little more or less than somebody asked
 * for. Ours asks for the coins, at any price up to 5% above the market, and what
 * is not there at once is not bought.
 */
function meant(order: Said, name: string): Said {
  // Unsaid it is this one: from a program, with the money of the account.
  const body = order['type'] ? { ...order, source: 'spot-api' } : order
  if (name === 'a purchase in coins') {
    expect(body).toMatchObject({ type: 'buy-market', amount: '1200' })
    return { ...body, type: 'buy-ioc', amount: '0.02', price: '63000' }
  }
  if (name === 'a purchase in coins behind a price') {
    const { orderValue, ...others } = body
    expect(orderValue).toBe('1220')
    return {
      ...others,
      orderType: 'limit',
      orderPrice: '64050',
      orderSize: '0.02',
    }
  }
  return body
}

describe('live', () => {
  it.each(CASES)('%s', async (name, order) => {
    const asked = {
      tgtCcy: 'base_ccy',
      clientOrderId: OWN_ID,
      mode: 'live',
      ...order,
    }
    const [sent, ...more] = await ours(asked)
    expect(more).toEqual([])
    const { sent: theirs } = await placeOnWire(
      htxCcxtVenue,
      asked as Partial<OrderParams> & { mode: 'live' },
    )
    const [key, ...others] = theirs
    expect(others).toEqual([])
    expect([sent.host, sent.path]).toEqual(['api.htx.com', key.path])
    expect(sent.body as Said).toEqual(meant(unsigned(key.body), name))
  })
})

describe('a cancel', () => {
  const read = ({ path, body }: WireMessage) => [path, unsigned(body)]

  it('of an order', async () => {
    const [sent, ...more] = await ours({ action: 'cancel', orderId: '77' })
    expect(more).toEqual([])
    const { sent: key } = await cancelOnWire(htxCcxtVenue, '77')
    expect(sent.path).toBe('/v1/order/orders/77/submitcancel')
    expect(key.map(({ path }) => path)).toEqual([sent.path])
  })

  it('of one that waits, which goes by our id', async () => {
    const sent = await ours({ action: 'cancel', orderId: OWN_ID })
    const { sent: key } = await cancelOnWire(htxCcxtVenue, OWN_ID, {
      trigger: true,
    })
    expect(sent.map(read)).toEqual([
      ['/v2/algo-orders/cancellation', { clientOrderIds: [OWN_ID] }],
    ])
    expect(key.map(read)).toEqual(sent.map(read))
  })

  it('of one whose price came looks for the order it became', async () => {
    net.answers['/v2/algo-orders/cancellation'] = htxSays2({
      accepted: [],
      rejected: [OWN_ID],
    })
    net.answers['/v2/algo-orders/specific'] = htxSays2({
      clientOrderId: OWN_ID,
      symbol: 'btcusdt',
      orderSide: 'sell',
      orderType: 'limit',
      timeInForce: 'gtc',
      orderPrice: '69000',
      orderSize: '0.02',
      stopPrice: '70000',
      orderStatus: 'triggered',
      orderId: 77,
      orderOrigTime: 1,
    })
    net.answers['/v1/order/orders/77'] = htxSays({
      id: 77,
      symbol: 'btcusdt',
      'client-order-id': OWN_ID,
      'account-id': 7,
      source: 'spot-api',
      type: 'sell-limit',
      amount: '0.02',
      price: '69000',
      state: 'submitted',
      'created-at': 1,
      'field-amount': '0',
      'field-cash-amount': '0',
    })
    const sent = await ours({ action: 'cancel', orderId: OWN_ID })
    expect(sent.map(({ path }) => path)).toEqual([
      '/v2/algo-orders/cancellation',
      '/v1/order/orders/77/submitcancel',
    ])
  })
})
