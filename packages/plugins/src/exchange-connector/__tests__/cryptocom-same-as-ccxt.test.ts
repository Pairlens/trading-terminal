// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for Crypto.com.
 *
 * What the app ran until this one is the answer key: same order, and what
 * leaves is compared field by field. Where the two differ on purpose it says so
 * here, with the reason.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createCryptocomMarketConnectorPlugin,
  cryptocomMarketConnectorManifest,
} from '../cryptocom'
import { cryptocomCcxtVenue } from '../../ccxt-connector/venues/cryptocom'
import {
  CRYPTOCOM_ACCOUNT,
  cryptocomSaysOne,
  fakeCryptocom,
} from '../../test-utils/fake-cryptocom'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'
const PAIR = 'BTC-USD'

type Said = Record<string, any>

const placed = cryptocomSaysOne({ order_id: '77', client_oid: OWN_ID })
const net = fakeCryptocom({
  'private/create-order': placed,
  'private/advanced/create-order': placed,
  'private/cancel-order': { code: 0 },
  'private/advanced/cancel-order': { code: 0 },
})
let plugin: PluginInstance

beforeAll(async () => {
  plugin = createCryptocomMarketConnectorPlugin(
    cryptocomMarketConnectorManifest,
    {
      network: net.network,
      storage: { read: async () => null, write: async () => {} },
    },
  )
  for (const mode of ['live', 'paper'] as const) {
    const account = { ...CRYPTOCOM_ACCOUNT, credentialId: mode, mode }
    await plugin.initialize?.(account)
  }
})
afterAll(() => plugin.destroy?.())

async function ours(
  params: Said,
  mode: 'live' | 'paper' = 'live',
): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const market = 'cryptocom'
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
]

/**
 * What ccxt sends, as we mean it.
 *
 * - It gives the order no id of ours, and without one nobody can look up an
 *   order whose answer got lost.
 * - A stop goes where Crypto.com takes them since 17 December 2025. The address
 *   ccxt knows is the one from before.
 * - It leaves open what price a stop goes by, and then that is an average over
 *   several exchanges and not the price on the chart.
 */
function meant({ method, params }: Said, order: Said): Said {
  const { spot_margin: money, ...rest } = params
  expect(money).toBe('SPOT')
  const own = {
    ...rest,
    client_oid: OWN_ID,
    ...(order['type'] === 'limit' ? { time_in_force: 'GOOD_TILL_CANCEL' } : {}),
  }
  return order['trigger']
    ? {
        method: method.replace('private/', 'private/advanced/'),
        params: { ...own, ref_price_type: 'LAST_PRICE' },
      }
    : { method, params: { ...own, spot_margin: 'SPOT' } }
}

describe.each(['live', 'paper'] as const)('%s', (mode) => {
  it.each(CASES)('%s', async (_name, order) => {
    const asked = {
      tgtCcy: 'base_ccy',
      clientOrderId: OWN_ID,
      mode,
      ...order,
    }
    const [sent, ...more] = await ours(asked, mode)
    expect(more).toEqual([])
    const { sent: theirs } = await placeOnWire(
      cryptocomCcxtVenue,
      asked as Partial<OrderParams> & { mode: 'live' | 'paper' },
    )
    const [key, ...others] = theirs
    expect(others).toEqual([])
    expect(sent.host.split('.').slice(1)).toEqual(key.host.split('.').slice(1))
    const { method, params } = sent.body as Said
    const said: Said = { method, params }
    expect(said).toEqual(meant(key.body, order))
  })
})

describe('what ccxt could not send', () => {
  it('a purchase for so much money', async () => {
    const [sent] = await ours({
      ...market,
      size: '250',
      tgtCcy: 'quote_ccy',
      clientOrderId: OWN_ID,
    })
    expect(sent.body['params']).toEqual({
      instrument_name: 'BTC_USD',
      side: 'BUY',
      type: 'MARKET',
      notional: '250',
      client_oid: OWN_ID,
      spot_margin: 'SPOT',
    })
  })
})

describe('a cancel', () => {
  it('of an order', async () => {
    const [sent, ...more] = await ours({ action: 'cancel', orderId: '77' })
    expect(more).toEqual([])
    const { sent: key } = await cancelOnWire(cryptocomCcxtVenue, '77')
    const { method, params } = sent.body as Said
    expect(key[0].body).toMatchObject({ method, params })
    expect(params).toEqual({ order_id: '77' })
  })

  it('of one that waits goes to the place for those', async () => {
    const sent = await ours({ action: 'cancel', orderId: 'advanced-77' })
    expect(sent.map(({ body }) => body)).toMatchObject([
      { method: 'private/advanced/cancel-order', params: { order_id: '77' } },
    ])
  })
})
