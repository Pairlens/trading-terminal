// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for Gate.
 *
 * What the app ran until this one is the answer key: same order, and what
 * leaves is compared field by field. Where the two differ on purpose it says so
 * here, with the reason.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createGateMarketConnectorPlugin,
  gateMarketConnectorManifest,
} from '../gate'
import { gateCcxtVenue } from '../../ccxt-connector/venues/gate'
import {
  GATE_ACCOUNT,
  GATE_UNIFIED,
  fakeGate,
  gateNo,
  gateTook,
} from '../../test-utils/fake-gate'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'
const PAIR = 'BTC-USDT'

type Mode = 'live' | 'paper'
type Said = Record<string, any>

const ANSWERS = {
  '/spot/orders': gateTook('77'),
  '/spot/price_orders': { id: 78, id_string: '78' },
  '/spot/orders/77': gateTook('77'),
}
const classic = fakeGate(ANSWERS)
const unified = fakeGate({ ...ANSWERS, ...GATE_UNIFIED })

const start = (net: typeof classic) =>
  createGateMarketConnectorPlugin(gateMarketConnectorManifest, {
    network: net.network,
    storage: { read: async () => null, write: async () => {} },
  })

let plugin: PluginInstance
let inOne: PluginInstance
beforeAll(async () => {
  plugin = start(classic)
  inOne = start(unified)
  for (const mode of ['live', 'paper']) {
    const account = { ...GATE_ACCOUNT, credentialId: mode, mode }
    await plugin.initialize?.(account)
    await inOne.initialize?.(account)
  }
})
afterAll(async () => {
  await plugin.destroy?.()
  await inOne.destroy?.()
})

async function ours(
  mode: Mode,
  params: Said,
  [from, net] = [plugin, classic],
): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const market = 'gate'
  const result = await from.execute({
    capability: 'trading:orders',
    params: {
      action: 'place',
      market,
      pair: PAIR,
      credentialId: mode,
      mode,
      ...params,
    },
    context: { pair: PAIR, market, timeframe: '1m', mode, country: 'ES' },
  })
  expect(result).toMatchObject({ success: true })
  return [...net.sent]
}

const theirs = async (order: Partial<OrderParams> & { mode: Mode }) =>
  (await placeOnWire(gateCcxtVenue, order)).sent

const limit = { side: 'buy', type: 'limit', size: '0.02', price: '59000' }
const market = { side: 'buy', type: 'market', size: '0.02' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }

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
  ['a purchase behind a price', { ...limit, trigger: target }],
]

/** What ccxt sends, as we mean it. */
function meant({ via, body, path }: WireMessage, name: string): Said {
  // Most of them go over its socket, in an envelope. The order inside is the
  // one of the address, and there is where ours go.
  const order: Said =
    via === 'socket'
      ? { ...(body['payload'] as Said)['req_param'] }
      : { ...body }
  if (order['put']) {
    // An id where nobody reads one: such an order has none at Gate.
    const { text, ...trigger } = order['trigger']
    expect(text).toBe(`t-${OWN_ID}`)
    return { path, body: { ...order, trigger } }
  }
  // Said nothing, it is the account the key is for.
  expect(order['account']).toBe('spot')
  delete order['account']
  if (name === 'a limit') {
    // Said out loud, as what it is when nobody says it.
    order['time_in_force'] = 'gtc'
  }
  if (name === 'a purchase in coins') {
    // Gate buys at market for money only, so ccxt sends what the coins cost by
    // the last price, and the account gets a little more or less than somebody
    // asked for. Ours asks for the coins, at any price up to 5% above the
    // market, and what is not there at once is not bought.
    expect(order['amount']).toBe('1200')
    Object.assign(order, { type: 'limit', amount: '0.02', price: '63000' })
  }
  return { path: '/api/v4/spot/orders', body: order }
}

const HOSTS = { live: 'api.gateio.ws', paper: 'api-testnet.gateapi.io' }

describe.each(['live', 'paper'] as const)('%s', (mode) => {
  it.each(CASES)('%s', async (name, order) => {
    const asked = { tgtCcy: 'base_ccy', clientOrderId: OWN_ID, mode, ...order }
    const [sent, ...more] = await ours(mode, asked)
    expect(more).toEqual([])
    const [key, ...others] = await theirs(
      asked as Partial<OrderParams> & { mode: Mode },
    )
    expect(others).toEqual([])
    const { path, body, host, via } = sent
    expect({ path, body } as Said).toEqual(meant(key, name))
    expect([via, host]).toEqual(['rest', HOSTS[mode]])
  })
})

describe('in a unified account', () => {
  it.each(CASES)('%s', async (_, order) => {
    const asked = { tgtCcy: 'base_ccy', clientOrderId: OWN_ID, ...order }
    const [sent] = await ours('live', asked, [inOne, unified])
    const [same] = await ours('live', asked)
    // Only one that waits has to say which kind of account it is for.
    const { put } = same.body as Said
    expect(sent.body as Said).toEqual(
      put ? { ...same.body, put: { ...put, account: 'unified' } } : same.body,
    )
  })
})

describe('a cancel', () => {
  const read = ({ host, path, body }: WireMessage) => [host, path, body]

  it('of an order', async () => {
    const [sent, ...more] = await ours('live', {
      action: 'cancel',
      orderId: '77',
    })
    expect(more).toEqual([])
    expect(read(sent)).toEqual([
      'api.gateio.ws',
      '/api/v4/spot/orders/77',
      { currency_pair: 'BTC_USDT' },
    ])
    // ccxt tries its socket first, and this when that one has no answer.
    const { sent: key } = await cancelOnWire(gateCcxtVenue, '77')
    expect(key.map(({ via }) => via)).toContain('rest')
    expect(key.filter(({ via }) => via === 'rest').map(read)[0]).toEqual([
      'api.gateio.ws',
      '/api/v4/spot/orders/77',
      expect.objectContaining({ currency_pair: 'BTC_USDT' }),
    ])
  })

  it('of one that waits, which has another number and address', async () => {
    const net = fakeGate({
      '/spot/orders/78': gateNo('ORDER_NOT_FOUND', 'No such order', 404),
      '/spot/price_orders/78': { id: 78 },
    })
    const other = start(net)
    await other.initialize?.({
      ...GATE_ACCOUNT,
      credentialId: 'live',
      mode: 'live',
    })
    const sent = await ours('live', { action: 'cancel', orderId: '78' }, [
      other,
      net,
    ])
    await other.destroy?.()
    expect(sent.map(({ path }) => path)).toEqual([
      '/api/v4/spot/orders/78',
      '/api/v4/spot/price_orders/78',
    ])
  })
})
