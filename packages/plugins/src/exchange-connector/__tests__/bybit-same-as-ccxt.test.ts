// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for both of ByBit's connectors.
 *
 * What the app ran until this one is the answer key: same key, same country,
 * same order, and what leaves is compared field by field. Where the two differ
 * it is said here and why.
 */
import { createHmac } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  bybitFuturesMarketConnectorManifest,
  bybitMarketConnectorManifest,
  createBybitFuturesMarketConnectorPlugin,
  createBybitMarketConnectorPlugin,
} from '../bybit'
import { bybitCcxtVenue } from '../../ccxt-connector/venues/bybit'
import { bybitFuturesCcxtVenue } from '../../ccxt-futures-connector/venues/bybit-futures'
import {
  BYBIT_ACCOUNT,
  bybitNo,
  bybitSays,
  fakeBybit,
} from '../../test-utils/fake-bybit'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'

const CCXT = { bybit: bybitCcxtVenue, 'bybit-futures': bybitFuturesCcxtVenue }
type Venue = keyof typeof CCXT
type Mode = 'live' | 'paper'

const done = bybitSays({ orderId: '77', orderLinkId: OWN_ID })
const net = fakeBybit({
  '/v5/order/create': done,
  '/v5/order/cancel': done,
})
const own = {
  network: net.network,
  storage: { read: async () => null, write: async () => {} },
}
let plugins: Record<string, PluginInstance> = {}

beforeAll(async () => {
  plugins = {
    bybit: createBybitMarketConnectorPlugin(bybitMarketConnectorManifest, own),
    'bybit-futures': createBybitFuturesMarketConnectorPlugin(
      bybitFuturesMarketConnectorManifest,
      own,
    ),
  }
  for (const plugin of Object.values(plugins)) {
    for (const mode of ['live', 'paper']) {
      await plugin.initialize?.({
        ...BYBIT_ACCOUNT,
        credentialId: mode,
        mode,
        country: 'AR',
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
  const pair = market === 'bybit' ? 'BTC-USDT' : 'BTC-USDT-USDT'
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
    context: { pair, market, timeframe: '1m', mode, country: 'AR' },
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
      futures: venue !== 'bybit',
      answer: () => done,
    })
  ).sent

/** ByBit's own rule: when, who, for how long, and all that was said. */
function isSigned({ headers, body }: WireMessage): boolean {
  const { 'x-bapi-timestamp': at, 'x-bapi-recv-window': late } = headers
  const right = createHmac('sha256', BYBIT_ACCOUNT.apiSecret)
    .update(`${at}${BYBIT_ACCOUNT.apiKey}${late}${JSON.stringify(body)}`)
    .digest('hex')
  return (
    headers['x-bapi-api-key'] === BYBIT_ACCOUNT.apiKey &&
    headers['x-bapi-sign'] === right
  )
}

const read = ({ host, path, body }: WireMessage) => ({ host, path, body })

/** What differs. None of it changes an order, only where one goes. */
function sayingMore(message: WireMessage) {
  const { host, path, body: said } = read(message)
  const body = { ...said }
  if (path === '/v5/order/create') {
    // How long a limit waits. Not said, it is this.
    if (body['orderType'] === 'Limit') body['timeInForce'] = 'GTC'
    if (body['category'] === 'spot') {
      // Coins have no position, so ByBit does not read it here.
      delete body['reduceOnly']
      // What a size counts is always said, also where it is what ByBit takes it
      // for: a purchase at the market.
      if (body['orderType'] === 'Market') body['marketUnit'] ??= 'quoteCoin'
    }
    if ('stopLoss' in body) body['slOrderType'] ??= 'Market'
    if ('takeProfit' in body) body['tpOrderType'] ??= 'Market'
  }
  // The answer key is asked from Spain, and still sends people to the company
  // in the Netherlands, which closed in September 2025.
  return { host: host === 'api.bybit.nl' ? 'api.bybit.com' : host, path, body }
}

type Case = [name: string, order: Record<string, unknown>]
const limit = { side: 'buy', type: 'limit', size: '3', price: '59000' }
const market = { side: 'buy', type: 'market', size: '3' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }
const exits = { stopPrice: '55000', targetPrice: '70000' }

const SPOT: Array<Case> = [
  ['a limit', limit],
  ['a purchase in coins', market],
  ['a purchase for money', { ...market, size: '250', tgtCcy: 'quote_ccy' }],
  ['a sale in coins', { ...market, side: 'sell' }],
  ['a stop', { ...market, side: 'sell', trigger: stop }],
  [
    'a target at a limit',
    { ...limit, side: 'sell', price: '69000', trigger: target },
  ],
  ['a limit with a stop and a target', { ...limit, exits }],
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
  ['one with a stop and a target', { ...market, exits }],
]

describe.each(['live', 'paper'] as const)('%s', (mode) => {
  for (const [venue, cases, tgtCcy] of [
    ['bybit', SPOT, 'base_ccy'],
    ['bybit-futures', FUTURES, 'contracts'],
  ] as const) {
    const futures = venue !== 'bybit'
    describe(venue, () => {
      it.each(cases)('%s', async (_, order) => {
        const asked = { tgtCcy, clientOrderId: OWN_ID, mode, ...order }
        const mine = await ours(venue, mode, asked)
        const key = await theirs(venue, asked)
        expect(mine.map(read)).toEqual(key.map(sayingMore))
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
        expect(mine.map(read)).toEqual(sent.map(sayingMore))
      })
    })
  }
})

it('looks for an order for coins in each place it may be', async () => {
  const there = net.answers['/v5/order/cancel']
  net.answers['/v5/order/cancel'] = ({ body }) =>
    body.orderFilter === 'tpslOrder'
      ? done
      : bybitNo(170213, 'Order does not exist.')
  const mine = await ours('bybit', 'live', { action: 'cancel', orderId: '88' })
  net.answers['/v5/order/cancel'] = there
  expect(mine.map(({ body }) => body['orderFilter'])).toEqual([
    'Order',
    'tpslOrder',
  ])
})
