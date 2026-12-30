// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Reads an order the way the venue would: off the wire.
 *
 * A fake exchange can only confirm that ccxt was CALLED with a stop loss. It
 * cannot tell you that the class then dropped it, and that is how a stop loss
 * on Kraken spent months going out as a market sell with a passing test behind
 * it. So this runs the venue's real ccxt class, with its own request builder
 * and its own sandbox switch, and takes the message at the last step before
 * the network.
 *
 * `tapVenue` returns a copy of the venue config, so it works at both heights:
 * under a trading runtime (`placeOnWire`, below) or under a whole plugin
 * through `createCcxtConnectorPlugin(tap.venue, manifest)`.
 */

import { trimMarket } from '../ccxt-connector/markets'
import { CcxtTradingRuntime } from '../ccxt-connector/orders'
import { trimFuturesMarket } from '../ccxt-futures-connector/futures-markets'
import { CcxtFuturesTradingRuntime } from '../ccxt-futures-connector/futures-orders'
import type { CcxtVenueConfig } from '../ccxt-connector/types'
import type { CcxtFuturesVenueConfig } from '../ccxt-futures-connector/futures-types'
import type { OrderParams, OrderResult } from '@pairlens/market-engine/types'

export type WireMessage = {
  via: 'rest' | 'socket'
  host: string
  path: string
  /** Headers a venue reads its demo mode from, lower-cased. */
  headers: Record<string, string>
  /**
   * What the venue parses: the JSON or form body and the query together, or
   * the whole socket frame. A field in the wrong place inside a frame is a
   * field the venue does not read, so frames are left exactly as sent.
   */
  body: Record<string, unknown>
}

export type VenueTap<TVenue> = {
  venue: TVenue
  sent: Array<WireMessage>
}

/** What an order comes back with when it got as far as the network. */
export const READ_NOT_SENT = 'order-wire: read, not sent'

type AnyVenue = CcxtVenueConfig | CcxtFuturesVenueConfig

/** Bitget and ByBit read an order by the kind of account it lands on. */
export type WireAccount = 'unified' | 'classic'

/** The price every tapped venue quotes, for the orders that need one. */
export const WIRE_PRICE = 60_000

/** Coins in one futures contract. Not 1, so that a mix-up shows. */
export const WIRE_CONTRACT = 0.001

export const WIRE_CREDENTIALS = {
  apiKey: 'Qk81PzL0aaaaaaaaaaaaa77Xw',
  apiSecret: 'c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0',
  passphrase: 'phrase',
}

/** How each venue spells BTC against its quote, where it is not `BTCUSDT`. */
const MARKET_IDS: Record<string, string> = {
  okx: 'BTC-USDT',
  gate: 'BTC_USDT',
  kucoin: 'BTC-USDT',
  bitvavo: 'BTC-EUR',
  coinbase: 'BTC-USD',
  cryptocom: 'BTC_USD',
  htx: 'btcusdt',
  bitfinex: 'tBTCUST',
  upbit: 'USDT-BTC',
  'okx-futures': 'BTC-USDT-SWAP',
  'kucoin-futures': 'XBTUSDTM',
  'kraken-futures': 'PF_XBTUSD',
}

const QUOTES: Record<string, string> = {
  bitvavo: 'EUR',
  coinbase: 'USD',
  cryptocom: 'USD',
  'kraken-futures': 'USD',
}

/** The pair a tapped venue lists. */
export function wirePair(venue: AnyVenue, futures = false): string {
  const quote = QUOTES[venue.marketId] ?? 'USDT'
  return futures ? `BTC-${quote}-${quote}` : `BTC-${quote}`
}

/**
 * The venue, with everything it sends handed back instead of sent.
 *
 * An order is answered with an error by default, because a test about what
 * goes out needs no reply. Pass `answer` to return the venue's response body
 * and let the connector carry on.
 */
export function tapVenue<TVenue extends AnyVenue>(
  venue: TVenue,
  {
    futures = false,
    account = 'unified',
    margin = 'isolated',
    answer,
  }: {
    futures?: boolean
    account?: WireAccount
    margin?: 'isolated' | 'cross'
    answer?: (message: WireMessage) => unknown
  } = {},
): VenueTap<TVenue> {
  const sent: Array<WireMessage> = []
  const reply = (message: WireMessage): unknown => {
    sent.push(message)
    if (answer) return answer(message)
    throw new Error(READ_NOT_SENT)
  }

  const load = venue.loadExchangeClass as () => Promise<
    new (config: object) => any
  >
  const loadExchangeClass = async () => {
    const Base = await load()
    return class Tapped extends Base {
      constructor(config: object) {
        super(config)
        // On the instance and not the prototype: some venue classes come
        // wrapped (Kraken's candle guard) and build a plain ccxt object.
        Object.assign(this, wireOverrides(this))
        // Nobody to be polite to, and the waits add up to half a minute.
        ;(this as { enableRateLimit?: boolean }).enableRateLimit = false
      }
    }
  }

  /** What stands in for the network on one exchange instance. */
  const wireOverrides = (exchange: any) => ({
    // Asked to reload, it does: a price read before the order leaves a
    // stand-in table behind, and that one knows no precisions.
    loadMarkets: async (reload = false) => {
      if (reload || exchange.markets === undefined) {
        const market = exchange.safeMarketStructure(wireMarket(venue, futures))
        // The trimmed row, because that is all an order ever gets to see.
        exchange.setMarkets([
          futures ? trimFuturesMarket(market) : trimMarket(market),
        ])
      }
      return exchange.markets
    },
    fetchTicker: async () => ({ last: WIRE_PRICE }),
    // Dollars against dollars, or against the euro, cost about one of them.
    fetchOHLCV: async (symbol: string) => {
      const price = symbol.startsWith('BTC/') ? WIRE_PRICE : 1
      return [[Date.now(), price, price, price, price, 1]]
    },
    authenticate: async () => 'token',
    fetch: async (
      url: string,
      method = 'GET',
      headers?: Record<string, string>,
      body?: string,
    ) => {
      const { host, pathname, searchParams } = new URL(url)
      // Reads an order needs along the way (accounts, position mode).
      if (method === 'GET') {
        if (pathname === '/v5/user/query-api')
          return { result: { uta: account === 'unified' ? 1 : 0 } }
        // Bitget has no flag: this address only answers a unified account.
        if (pathname === '/api/v3/account/settings' && account === 'classic')
          throw new Error('order-wire: a classic account')
        if (pathname === '/api/v2/position/getMarginMode')
          return { data: { marginMode: margin.toUpperCase() } }
        if (pathname === '/v1/account/accounts')
          return { data: [{ id: 7, type: 'spot', state: 'working' }] }
        return {}
      }
      return reply({
        via: 'rest',
        host,
        path: pathname,
        headers: lowerKeys({ ...exchange.headers, ...headers }),
        body: { ...Object.fromEntries(searchParams), ...parseBody(body) },
      })
    },
    watch: async (url: string, _hash: string, frame?: object) => {
      const { host, pathname } = new URL(url)
      return reply({
        via: 'socket',
        host,
        path: pathname,
        headers: {},
        body: { ...frame },
      })
    },
  })

  return {
    venue: { ...venue, loadExchangeClass } as unknown as TVenue,
    sent,
  }
}

type WireOptions = {
  futures?: boolean
  account?: WireAccount
  margin?: 'isolated' | 'cross'
  /** See `tapVenue`: without it every order is answered with an error. */
  answer?: (message: WireMessage) => unknown
}
type Tapped = { sent: Array<WireMessage>; result: OrderResult }
type Runtime = CcxtTradingRuntime | CcxtFuturesTradingRuntime

/** Places one order and hands back what it put on the wire. */
export async function placeOnWire(
  venue: AnyVenue,
  order: Partial<OrderParams> & { mode: 'paper' | 'live' },
  options: WireOptions = {},
): Promise<Tapped> {
  const { futures = false } = options
  return onWire(venue, order.mode, options, (runtime, slot) =>
    runtime.placeOrder(
      {
        market: venue.marketId,
        pair: wirePair(venue, futures),
        side: 'sell',
        type: 'market',
        size: '10',
        ...(futures ? {} : { tgtCcy: 'base_ccy' as const }),
        ...order,
      },
      slot,
    ),
  )
}

/** Cancels one live order and hands back what it put on the wire. */
export async function cancelOnWire(
  venue: AnyVenue,
  orderId: string,
  options: WireOptions & { trigger?: boolean } = {},
): Promise<Tapped> {
  return onWire(venue, 'live', options, (runtime, slot) =>
    runtime.cancelOrder(orderId, wirePair(venue, options.futures), slot, {
      trigger: options.trigger,
    }),
  )
}

async function onWire(
  venue: AnyVenue,
  mode: 'paper' | 'live',
  options: WireOptions,
  act: (
    runtime: Runtime,
    slot: Parameters<Runtime['placeOrder']>[1],
  ) => Promise<OrderResult>,
): Promise<Tapped> {
  const tap = tapVenue(venue, options)
  const ensureMarkets = async (exchange: {
    loadMarkets: () => Promise<unknown>
  }) => void (await exchange.loadMarkets())
  const runtime = options.futures
    ? new CcxtFuturesTradingRuntime({
        venue: tap.venue as CcxtFuturesVenueConfig,
        ensureMarkets,
      })
    : new CcxtTradingRuntime({ venue: tap.venue, ensureMarkets })
  try {
    const result = await act(runtime, {
      id: 'wire',
      credentials: { ...WIRE_CREDENTIALS },
      mode,
      country: 'ES',
      privateWsClient: null,
      orderCallback: null,
      balanceCallback: null,
      currentPair: '',
    })
    return { sent: tap.sent, result }
  } finally {
    await runtime.destroy()
  }
}

/** The one market a tapped venue lists, as ccxt describes it. */
export function wireMarket(venue: AnyVenue, futures: boolean) {
  const quote = QUOTES[venue.marketId] ?? 'USDT'
  const id = MARKET_IDS[venue.marketId] ?? `BTC${quote}`
  // Bitfinex counts significant digits and everyone else takes a step.
  const precision =
    venue.marketId === 'bitfinex'
      ? { amount: 8, price: 5 }
      : { amount: futures ? 1 : 0.00001, price: 0.1, cost: 0.01 }
  return {
    id,
    lowercaseId: id.toLowerCase(),
    symbol: futures ? `BTC/${quote}:${quote}` : `BTC/${quote}`,
    base: 'BTC',
    quote,
    baseId: 'BTC',
    quoteId: quote,
    type: futures ? 'swap' : 'spot',
    spot: !futures,
    swap: futures,
    contract: futures,
    active: true,
    ...(futures
      ? {
          settle: quote,
          settleId: quote,
          linear: true,
          inverse: false,
          contractSize: WIRE_CONTRACT,
        }
      : {}),
    precision,
    limits: { amount: {}, price: {}, cost: {}, leverage: {} },
    // Binance reads the order types a symbol takes off its own market row, and
    // KuCoin the step for a buy sized in money.
    info: {
      quoteIncrement: '0.000001',
      orderTypes: [
        'LIMIT',
        'MARKET',
        'STOP_LOSS',
        'STOP_LOSS_LIMIT',
        'TAKE_PROFIT_LIMIT',
        'STOP',
        'STOP_MARKET',
        'TAKE_PROFIT',
        'TAKE_PROFIT_MARKET',
      ],
    },
  }
}

function parseBody(body: string | undefined): Record<string, unknown> {
  if (!body) return {}
  if (!/^\s*[[{]/.test(body))
    return Object.fromEntries(new URLSearchParams(body))
  const parsed: unknown = JSON.parse(body)
  // OKX places a single order through its batch endpoint.
  return (Array.isArray(parsed) ? parsed[0] : parsed) as Record<string, unknown>
}

function lowerKeys(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  )
}
