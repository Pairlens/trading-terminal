// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for Coinbase.
 *
 * What the app ran until this one is the answer key: same order, and what
 * leaves is compared field by field. Where the two differ on purpose it says so
 * here, with the reason.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  coinbaseMarketConnectorManifest,
  createCoinbaseMarketConnectorPlugin,
} from '../coinbase'
import { coinbaseCcxtVenue } from '../../ccxt-connector/venues/coinbase'
import {
  COINBASE_ACCOUNT,
  coinbaseTook,
  fakeCoinbase,
} from '../../test-utils/fake-coinbase'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'
const PAIR = 'BTC-USD'

type Mode = 'live' | 'paper'
type Said = Record<string, any>

const net = fakeCoinbase({
  '/orders': coinbaseTook('77'),
  '/orders/preview': { errs: [], order_total: '1' },
  '/orders/batch_cancel': {
    results: [
      {
        success: true,
        failure_reason: 'UNKNOWN_CANCEL_FAILURE_REASON',
        order_id: '77',
      },
    ],
  },
})
let plugin: PluginInstance

beforeAll(async () => {
  plugin = createCoinbaseMarketConnectorPlugin(
    coinbaseMarketConnectorManifest,
    {
      network: net.network,
      storage: { read: async () => null, write: async () => {} },
    },
  )
  for (const mode of ['live', 'paper']) {
    await plugin.initialize?.({ ...COINBASE_ACCOUNT, credentialId: mode, mode })
  }
})
afterAll(() => plugin.destroy?.())

async function ours(mode: Mode, params: Said): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const market = 'coinbase'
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
    context: { pair: PAIR, market, timeframe: '1m', mode, country: 'ES' },
  })
  expect(result).toMatchObject({ success: true })
  return [...net.sent]
}

const theirs = async (order: Partial<OrderParams> & { mode: Mode }) =>
  (await placeOnWire(coinbaseCcxtVenue, order)).sent

const limit = { side: 'buy', type: 'limit', size: '0.02', price: '59000' }
const market = { side: 'buy', type: 'market', size: '0.02' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }

const CASES: Array<[name: string, order: Said]> = [
  ['a limit', limit],
  ['a purchase in coins', market],
  ['a purchase for money', { ...market, size: '250', tgtCcy: 'quote_ccy' }],
  ['a sale in coins', { ...market, side: 'sell' }],
  [
    'a stop at a limit',
    { ...limit, side: 'sell', price: '54900', trigger: stop },
  ],
  [
    'a target at a limit',
    { ...limit, side: 'sell', price: '69000', trigger: target },
  ],
  [
    'a stop and a target as one',
    {
      ...market,
      side: 'sell',
      bracket: { stopPrice: '55000', targetPrice: '70000' },
    },
  ],
]

/** What ccxt sends, as we mean it. */
function meant({ path, body }: WireMessage, name: string, mode: Mode): Said {
  const { order_configuration: all, ...order } = body as Said
  if (name === 'a purchase in coins') {
    // It cannot buy coins, so it sends what they cost by the last price. Then
    // the account gets a little more or less than somebody asked for. Coinbase
    // takes a number of coins, and that is what goes out now.
    expect(all).toEqual({ market_market_ioc: { quote_size: '1200' } })
    all.market_market_ioc = { base_size: '0.02' }
  }
  if (name === 'a limit') {
    // Said out loud, as what it is when nobody says it.
    all.limit_limit_gtc = { ...all.limit_limit_gtc, post_only: false }
  }
  if (mode === 'live') expect(order['client_order_id']).toBe(OWN_ID)
  // An order that is only looked over has no id there, whatever goes along.
  else delete order['client_order_id']
  return { path, body: { ...order, order_configuration: all } }
}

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
    expect({ path, body } as Said).toEqual(meant(key, name, mode))
    expect([via, host]).toEqual(['rest', 'api.coinbase.com'])
    expect(path).toBe(
      mode === 'live'
        ? '/api/v3/brokerage/orders'
        : '/api/v3/brokerage/orders/preview',
    )
  })
})

it('a cancel', async () => {
  const [sent, ...more] = await ours('live', {
    action: 'cancel',
    orderId: '77',
  })
  expect(more).toEqual([])
  const { sent: key } = await cancelOnWire(coinbaseCcxtVenue, '77')
  expect(key).toHaveLength(1)
  const read = ({ host, path, body }: WireMessage) => [host, path, body]
  expect(read(sent)).toEqual(read(key[0]))
})
