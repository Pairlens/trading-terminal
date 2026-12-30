// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for both of KuCoin's connectors.
 *
 * What the app ran until this one is the answer key: same key, same order, and
 * what leaves is compared field by field. Where the two differ on purpose it is
 * said here with its reason. This is a classic account, the only kind ccxt knew
 * for coins without asking.
 */
import { createHmac } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createKucoinFuturesMarketConnectorPlugin,
  createKucoinMarketConnectorPlugin,
  kucoinFuturesMarketConnectorManifest,
  kucoinMarketConnectorManifest,
} from '../kucoin'
import { kucoinCcxtVenue } from '../../ccxt-connector/venues/kucoin'
import { kucoinFuturesCcxtVenue } from '../../ccxt-futures-connector/venues/kucoin-futures'
import {
  KUCOIN_ACCOUNT,
  fakeKucoin,
  kucoinSays,
} from '../../test-utils/fake-kucoin'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'
const CCXT = {
  kucoin: kucoinCcxtVenue,
  'kucoin-futures': kucoinFuturesCcxtVenue,
}
type Venue = keyof typeof CCXT
type Mode = 'live' | 'paper'
type Said = Record<string, unknown>

const taken = kucoinSays({ orderId: '77' })
const net = fakeKucoin({
  '/api/v1/hf/orders': taken,
  '/api/v1/hf/orders/test': taken,
  '/api/v1/hf/orders/77': kucoinSays({ orderId: '77' }),
  '/api/v1/stop-order': taken,
  '/api/v1/orders': taken,
  '/api/v1/orders/test': taken,
  '/api/v1/orders/77': kucoinSays({ cancelledOrderIds: ['77'] }),
})
const own = {
  network: net.network,
  storage: { read: async () => null, write: async () => {} },
}
let plugins: Record<string, PluginInstance> = {}

beforeAll(async () => {
  plugins = {
    kucoin: createKucoinMarketConnectorPlugin(
      kucoinMarketConnectorManifest,
      own,
    ),
    'kucoin-futures': createKucoinFuturesMarketConnectorPlugin(
      kucoinFuturesMarketConnectorManifest,
      own,
    ),
  }
  for (const plugin of Object.values(plugins)) {
    for (const mode of ['live', 'paper']) {
      await plugin.initialize?.({ ...KUCOIN_ACCOUNT, credentialId: mode, mode })
    }
  }
})
afterAll(async () => {
  for (const plugin of Object.values(plugins)) await plugin.destroy?.()
})

/** What the account has set for the market. */
function hasMargin(margin: 'cross' | 'isolated') {
  net.answers['/api/v2/position/getMarginMode'] = kucoinSays({
    symbol: 'XBTUSDTM',
    marginMode: margin.toUpperCase(),
  })
}

/** What we send: one order, and the leverage before it where one is set. */
async function ours(
  market: Venue,
  mode: Mode,
  params: Said,
): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const pair = market === 'kucoin' ? 'BTC-USDT' : 'BTC-USDT-USDT'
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
  margin?: 'cross' | 'isolated',
) =>
  (
    await placeOnWire(CCXT[venue], order, {
      futures: venue !== 'kucoin',
      margin,
      answer: () => taken,
    })
  ).sent

const seal = (words: string) =>
  createHmac('sha256', KUCOIN_ACCOUNT.apiSecret).update(words).digest('base64')

/** What a request has to say about who sends it, and nothing about anybody else. */
function isSigned({ headers, path, body }: WireMessage, method: string): void {
  const at = headers['kc-api-timestamp']
  const said =
    method === 'POST'
      ? `${path}${JSON.stringify(body)}`
      : `${path}?${new URLSearchParams(body as Record<string, string>).toString()}`
  expect(
    Object.fromEntries(
      Object.entries(headers).filter(([name]) => name.startsWith('kc-')),
    ),
  ).toEqual({
    'kc-api-key': KUCOIN_ACCOUNT.apiKey,
    'kc-api-key-version': '3',
    'kc-api-passphrase': seal(KUCOIN_ACCOUNT.passphrase),
    'kc-api-sign': seal(`${at}${method}${said}`),
    'kc-api-timestamp': at,
  })
}

/** Numbers one of them writes as text are the same number. */
const words = ({ path, body }: WireMessage): Said => ({
  path,
  ...Object.fromEntries(
    Object.entries(body).map(([name, value]) => [name, String(value)]),
  ),
})

/**
 * What ccxt sends, with two things of its own put right. Coins it sends to the
 * address that KuCoin's manual files under "abandoned". And a stop on futures
 * it sets off by the mark price unless told otherwise. Everywhere else in
 * Pairlens it is the last price, which is the one on the chart.
 */
const wordsOfTheirs = (message: WireMessage): Said => {
  const { path, ...said } = words(message)
  return {
    path:
      message.host === 'api-futures.kucoin.com'
        ? path
        : String(path).replace('/api/v1/orders', '/api/v1/hf/orders'),
    ...said,
    ...(said['stopPriceType'] === 'MP' ? { stopPriceType: 'TP' } : {}),
  }
}

type Case = [name: string, order: Said]
const limit = { side: 'buy', type: 'limit', size: '3', price: '59000' }
const market = { side: 'buy', type: 'market', size: '3' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }

const SPOT: Array<Case> = [
  ['a limit', limit],
  ['a purchase in coins', market],
  ['a purchase for money', { ...market, size: '250', tgtCcy: 'quote_ccy' }],
  ['a sale in coins', { ...market, side: 'sell' }],
]
const WAITING: Array<Case> = [
  ['a stop', { ...market, side: 'sell', trigger: stop }],
  [
    'a target at a limit',
    { ...limit, side: 'sell', price: '69000', trigger: target },
  ],
]
const closing = { side: 'sell', reduceOnly: true }
const FUTURES: Array<Case> = [
  ['a limit', limit],
  ['a market order', market],
  ['one that closes', { ...market, ...closing }],
  ['one with leverage', { ...limit, leverage: 7 }],
  ['a stop', { ...market, ...closing, trigger: stop }],
  [
    'a target at a limit',
    { ...limit, ...closing, price: '69000', trigger: target },
  ],
]

describe('kucoin', () => {
  const both = async (mode: Mode, order: Said) => {
    const asked = { tgtCcy: 'base_ccy', clientOrderId: OWN_ID, mode, ...order }
    const sent = await ours('kucoin', mode, asked)
    const key = await theirs(
      'kucoin',
      asked as Partial<OrderParams> & { mode: Mode },
    )
    expect(sent).toHaveLength(1)
    for (const message of sent) {
      expect(message).toMatchObject({ host: 'api.kucoin.com', via: 'rest' })
      isSigned(message, 'POST')
    }
    expect(sent.map(words)).toEqual(key.map(wordsOfTheirs))
  }

  it.each([...SPOT, ...WAITING])('%s', (_, order) => both('live', order))
  it.each(SPOT)('%s, on paper', (_, order) => both('paper', order))

  it('on paper takes no order that waits, and says so', async () => {
    net.sent.length = 0
    const pair = 'BTC-USDT'
    expect(
      await plugins['kucoin'].execute({
        capability: 'trading:orders',
        params: {
          action: 'place',
          market: 'kucoin',
          pair,
          credentialId: 'paper',
          mode: 'paper',
          tgtCcy: 'base_ccy',
          ...WAITING[0][1],
        },
        context: {
          pair,
          market: 'kucoin',
          timeframe: '1m',
          mode: 'paper',
          country: 'AR',
        },
      }),
    ).toMatchObject({
      success: false,
      error: expect.stringContaining('trigger'),
    })
    // ccxt had it looked over like an order without a trigger, and called that
    // a yes.
    expect(net.sent).toEqual([])
  })
})

describe('kucoin-futures', () => {
  const both = async (margin: 'cross' | 'isolated', order: Said) => {
    hasMargin(margin)
    const asked = {
      tgtCcy: 'contracts',
      clientOrderId: OWN_ID,
      mode: 'live',
      ...order,
    } as const
    const sent = await ours('kucoin-futures', 'live', asked)
    const key = await theirs(
      'kucoin-futures',
      asked as Partial<OrderParams> & { mode: Mode },
      margin,
    )
    for (const message of sent) {
      expect(message).toMatchObject({
        host: 'api-futures.kucoin.com',
        via: 'rest',
      })
      isSigned(message, 'POST')
    }
    return [sent.map(words), key.map(wordsOfTheirs)] as const
  }

  it.each(FUTURES)('%s', async (_, order) => {
    const [sent, key] = await both('cross', order)
    expect(sent).toEqual(
      key.map(({ leverage, ...each }) => ({
        ...each,
        // With shared money the leverage is a setting, and KuCoin does not read
        // the 1 that ccxt writes on every order.
        ...('type' in each || leverage === undefined ? {} : { leverage }),
      })),
    )
  })

  it.each(FUTURES)('%s, in isolated margin', async (_, order) => {
    const [sent, key] = await both('isolated', order)
    expect(sent).toEqual(
      key.map(({ leverage, ...each }) => ({
        ...each,
        // One that closes needs none, and ccxt says 1 there too.
        ...(each['reduceOnly'] === 'true' || leverage === undefined
          ? {}
          : { leverage }),
      })),
    )
  })

  it('on paper is looked over, which ccxt could not', async () => {
    hasMargin('cross')
    const live = { tgtCcy: 'contracts', clientOrderId: OWN_ID, mode: 'live' }
    for (const [, order] of FUTURES) {
      const [real] = (
        await ours('kucoin-futures', 'live', { ...live, ...order })
      )
        .slice(-1)
        .map(words)
      const paper = { ...live, ...order, mode: 'paper' }
      expect((await ours('kucoin-futures', 'paper', paper)).map(words)).toEqual(
        [{ ...real, path: '/api/v1/orders/test' }],
      )
    }
  })
})

describe('a cancel', () => {
  const cancel = { action: 'cancel', orderId: '77' }

  it.each(['kucoin', 'kucoin-futures'] as const)('at %s', async (market) => {
    const [sent, ...more] = await ours(market, 'live', cancel)
    expect(more).toEqual([])
    const { sent: key } = await cancelOnWire(CCXT[market], '77', {
      futures: market !== 'kucoin',
    })
    expect(key).toHaveLength(1)
    expect(sent.path).toBe(String(wordsOfTheirs(key[0])['path']))
    if (market === 'kucoin') {
      expect(sent.body).toEqual({ symbol: 'BTC-USDT' })
      isSigned(sent, 'DELETE')
    }
  })
})
