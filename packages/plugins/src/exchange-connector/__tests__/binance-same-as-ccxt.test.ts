// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for both of Binance's connectors.
 *
 * What the app ran until this one is the answer key: same key, same country,
 * same order, and what leaves is compared field by field. Where the two differ
 * it is said here and why.
 */
import { createHmac } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  binanceFuturesMarketConnectorManifest,
  binanceMarketConnectorManifest,
  createBinanceFuturesMarketConnectorPlugin,
  createBinanceMarketConnectorPlugin,
} from '../binance'
import { binanceCcxtVenue } from '../../ccxt-connector/venues/binance'
import { binanceFuturesCcxtVenue } from '../../ccxt-futures-connector/venues/binance-futures'
import {
  BINANCE_ACCOUNT,
  binanceNo,
  fakeBinance,
} from '../../test-utils/fake-binance'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'

const CCXT = {
  binance: binanceCcxtVenue,
  'binance-futures': binanceFuturesCcxtVenue,
}
type Venue = keyof typeof CCXT
type Mode = 'live' | 'paper'

const done = {
  orderId: 77,
  executedQty: '0',
  cummulativeQuoteQty: '0',
  avgPrice: '0',
}
const net = fakeBinance({
  '/api/v3/order': done,
  '/api/v3/orderList/oco': {
    orderReports: [
      { ...done, orderId: 78, type: 'LIMIT_MAKER' },
      { ...done, type: 'STOP_LOSS' },
    ],
  },
  '/fapi/v1/order': done,
  '/fapi/v1/algoOrder': { algoId: 88 },
})
const own = {
  network: net.network,
  storage: { read: async () => null, write: async () => {} },
}
let plugins: Record<string, PluginInstance> = {}

beforeAll(async () => {
  plugins = {
    binance: createBinanceMarketConnectorPlugin(
      binanceMarketConnectorManifest,
      own,
    ),
    'binance-futures': createBinanceFuturesMarketConnectorPlugin(
      binanceFuturesMarketConnectorManifest,
      own,
    ),
  }
  for (const plugin of Object.values(plugins)) {
    for (const mode of ['live', 'paper']) {
      await plugin.initialize?.({
        ...BINANCE_ACCOUNT,
        credentialId: mode,
        mode,
        country: 'ES',
      })
    }
  }
})
afterAll(async () => {
  for (const plugin of Object.values(plugins)) await plugin.destroy?.()
})

/** What we send: one order, and the leverage before it where one is set. */
async function ours(
  market: Venue,
  mode: Mode,
  params: Record<string, unknown>,
): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const pair = market === 'binance' ? 'BTC-USDT' : 'BTC-USDT-USDT'
  const result = await plugins[market].execute({
    capability: 'trading:orders',
    params: {
      action: 'place',
      market,
      pair,
      credentialId: mode,
      mode,
      ...params,
    },
    context: { pair, market, timeframe: '1m', mode, country: 'ES' },
  })
  expect(result).toMatchObject({ success: true })
  return [...net.sent]
}

const theirs = async (
  venue: Venue,
  order: Partial<OrderParams> & { mode: Mode },
) =>
  (
    await placeOnWire(CCXT[venue], order, {
      futures: venue !== 'binance',
      answer: () => ({ ...done, orderReports: [] }),
    })
  ).sent

/** Binance's own rule: all that was said, in the order it was said. */
function isSigned({ headers, body }: WireMessage): boolean {
  const { signature, ...said } = body as Record<string, string>
  const right = createHmac('sha256', BINANCE_ACCOUNT.apiSecret)
    .update(String(new URLSearchParams(said)))
    .digest('hex')
  return (
    headers['x-mbx-apikey'] === BINANCE_ACCOUNT.apiKey && signature === right
  )
}

/** What the exchange reads of it, without the moment it was sent. */
const read = ({ host, path, body }: WireMessage) => {
  const { timestamp: _, signature: __, recvWindow: ___, ...rest } = body
  return { host, path, body: rest }
}

/** What differs. None of it changes an order. */
function withoutHabits(message: WireMessage): WireMessage {
  // Its other test network, which does not know the keys of demo.binance.com.
  // Those are the ones we tell people to make, and futures go by them already.
  const host = message.host.replace(
    'testnet.binance.vision',
    'demo-api.binance.com',
  )
  const { newOrderRespType: detail, ...body } = message.body
  // How much it wants to hear back. An order that waits has nothing to say.
  if (detail && !('algoType' in body)) body['newOrderRespType'] = 'RESULT'
  // Said by us, and what it is when nobody says it.
  if ('algoType' in body && 'price' in body) body['timeInForce'] = 'GTC'
  // Ours is the id of the order we go by, which is the stop of the two.
  if ('listClientOrderId' in body) {
    const id = body['listClientOrderId']
    Object.assign(body, {
      listClientOrderId: `${id}-p`,
      belowClientOrderId: id,
    })
  }
  return { ...message, host, body }
}

type Case = [name: string, order: Record<string, unknown>]
const limit = { side: 'buy', type: 'limit', size: '3', price: '59000' }
const market = { side: 'buy', type: 'market', size: '3' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }

const SPOT: Array<Case> = [
  ['a limit', limit],
  ['a purchase in coins', market],
  ['a purchase for money', { ...market, size: '250', tgtCcy: 'quote_ccy' }],
  ['a sale in coins', { ...market, side: 'sell' }],
  ['a sale for money', { ...market, side: 'sell', tgtCcy: 'quote_ccy' }],
  ['a stop', { ...market, side: 'sell', trigger: stop }],
  [
    'a target at a limit',
    { ...limit, side: 'sell', price: '69000', trigger: target },
  ],
  [
    'a pair',
    {
      ...market,
      side: 'sell',
      bracket: { stopPrice: '55000', targetPrice: '70000' },
    },
  ],
]
const FUTURES: Array<Case> = [
  ['a limit', limit],
  ['a market order', market],
  ['one that closes', { ...market, side: 'sell', reduceOnly: true }],
  ['one with leverage', { ...limit, leverage: 7 }],
  ['a stop', { ...market, side: 'sell', reduceOnly: true, trigger: stop }],
  [
    'a target at a limit',
    {
      ...limit,
      side: 'sell',
      price: '69000',
      reduceOnly: true,
      trigger: target,
    },
  ],
]

describe.each(['live', 'paper'] as const)('%s', (mode) => {
  for (const [venue, cases, tgtCcy] of [
    ['binance', SPOT, 'base_ccy'],
    ['binance-futures', FUTURES, 'contracts'],
  ] as const) {
    const futures = venue !== 'binance'
    describe(venue, () => {
      it.each(cases)('%s', async (_, order) => {
        const asked = { tgtCcy, clientOrderId: OWN_ID, mode, ...order }
        const mine = await ours(venue, mode, asked)
        const key = await theirs(venue, asked)
        expect(mine.map(read)).toEqual(key.map(withoutHabits).map(read))
        for (const message of mine) expect(isSigned(message)).toBe(true)
      })

      it('a cancel', async () => {
        const mine = await ours(venue, mode, {
          action: 'cancel',
          orderId: '77',
        })
        expect(mine.map(({ body }) => body['orderId'])).toEqual(['77'])
        if (mode === 'paper') return
        const { sent } = await cancelOnWire(CCXT[venue], '77', { futures })
        expect(mine.map(read)).toEqual(sent.map(read))
      })
    })
  }

  it('a cancel of a contract that waits, which is on another list', async () => {
    const there = net.answers['/fapi/v1/order']
    net.answers['/fapi/v1/order'] = binanceNo(-2011, 'Unknown order sent.')
    const mine = await ours('binance-futures', mode, {
      action: 'cancel',
      orderId: '88',
    })
    net.answers['/fapi/v1/order'] = there
    expect(mine).toHaveLength(2)
    if (mode === 'paper') return
    const { sent } = await cancelOnWire(CCXT['binance-futures'], '88', {
      futures: true,
      trigger: true,
    })
    expect(mine.map(read)[1]).toEqual(sent.map(read)[0])
  })
})
