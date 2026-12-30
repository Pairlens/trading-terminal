// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Coinbase, for coins.
 * Written from https://docs.cdp.coinbase.com
 *
 * What is not obvious about it:
 * - It has two APIs over the same books. Advanced Trade has the accounts, and no
 *   web page may read a word of it. Coinbase Exchange, the older one, tells its
 *   prices to everybody. So prices come from the second, and all else from the
 *   first.
 * - Its pairs in USDC are the books in dollars under another name (`alias`), but
 *   for a few that have a book of their own. Exchange only knows the names in
 *   dollars. An order says the name that somebody chose, because that decides
 *   which money it takes.
 * - No stream has candles but one of five minutes, so the core makes them of
 *   trades.
 * - The past is asked for by the clock, 300 candles wide at most, and a minute
 *   without a trade is not in it. A question without a beginning gets the last
 *   350 there are, wherever they are. Answers are kept for five minutes by the
 *   address they were asked under, so no two of ours are the same.
 * - A trade has the side of whoever was waiting in the book, not of who came.
 * - `level2` wants a key, `level2_batch` is the same twenty times a second and
 *   does not.
 */

import { SPAN_MS } from '../format'
import {
  BROKERAGE,
  coinbaseAccount,
  coinbaseAccountSocket,
  refusal,
} from './coinbase-account'
import type { Ask, ExchangeFile, News, Topic } from '../format'
import type { Candle, Level, Market, Ticker, Timeframe, Trade } from '../types'

const PRICES = 'https://api.exchange.coinbase.com'

/** A pair as Advanced Trade lists it. */
type Product = {
  product_id: string
  base_currency_id: string
  quote_currency_id: string
  base_increment: string
  quote_increment: string
  price_increment: string
  base_min_size: string
  quote_min_size: string
  status: string
  trading_disabled: boolean
  is_disabled: boolean
  cancel_only: boolean
  view_only: boolean
  /** The book it is another name of. Empty when it has its own. */
  alias: string
}
/** The same as Exchange lists it. */
type ExchangeProduct = {
  id: string
  base_currency: string
  quote_currency: string
  base_increment: string
  quote_increment: string
  min_market_funds: string
  status: string
  trading_disabled: boolean
  cancel_only: boolean
}
type RawCandle = [
  seconds: number,
  low: number,
  high: number,
  open: number,
  close: number,
  volume: number,
]
type RawTrade = {
  trade_id: number
  side: 'buy' | 'sell'
  size: string
  price: string
  time: string
}
type RawLevel = [price: string, size: string, more?: unknown]

const get = <T>(path: string, read: (answer: any) => T): Ask<T> => ({
  to: `/products${path}`,
  read,
})

/** The book a market trades in, which may go by another name. */
export const bookOf = ({ id, own }: Market): string => String(own?.book ?? id)

const market = (raw: Product): Market => ({
  id: raw.product_id,
  kind: 'spot',
  base: raw.base_currency_id,
  quote: raw.quote_currency_id,
  open:
    raw.status === 'online' &&
    !raw.trading_disabled &&
    !raw.is_disabled &&
    !raw.cancel_only &&
    !raw.view_only,
  price: { step: raw.price_increment },
  size: {
    step: raw.base_increment,
    min: raw.base_min_size,
    minWorth: raw.quote_min_size,
  },
  contractSize: 1,
  own: { book: raw.alias || raw.product_id },
})

/**
 * What a web page gets of the same list. A book in dollars is there in USDC
 * too, unless USDC has one of its own for that coin.
 */
export function marketsInPage(raws: Array<ExchangeProduct>): Array<Market> {
  const online = raws.filter(({ status }) => status === 'online')
  const ids = new Set(online.map(({ id }) => id))
  return online.flatMap((raw) => {
    const { id, base_currency: base, quote_currency: quote } = raw
    const own: Market = {
      id,
      kind: 'spot',
      base,
      quote,
      open: !raw.trading_disabled && !raw.cancel_only,
      price: { step: raw.quote_increment },
      size: { step: raw.base_increment, minWorth: raw.min_market_funds },
      contractSize: 1,
      own: { book: id },
    }
    const twin = `${base}-USDC`
    return quote === 'USD' && base !== 'USDC' && !ids.has(twin)
      ? [own, { ...own, id: twin, quote: 'USDC' }]
      : [own]
  })
}

const TIMEFRAMES: Partial<Record<Timeframe, string>> = {
  '1m': '60',
  '5m': '300',
  '15m': '900',
  '1h': '3600',
  '6h': '21600',
  '1d': '86400',
}
const CANDLES = 300

const candle = ([at, low, high, open, close, volume]: RawCandle): Candle => ({
  ts: at * 1_000,
  open,
  high,
  low,
  close,
  volume,
})

const trade = (raw: RawTrade): Trade => ({
  id: String(raw.trade_id),
  price: Number(raw.price),
  size: Number(raw.size),
  side: raw.side === 'buy' ? 'sell' : 'buy',
  ts: Date.parse(raw.time),
})

const level = ([price, size]: RawLevel): Level => [Number(price), Number(size)]

const change = (last: number, open: number): number | null =>
  open > 0 ? ((last - open) / open) * 100 : null

/** A day of a book, with no word of what waits in it. */
type Day = Record<'open' | 'high' | 'low' | 'last' | 'volume', string>
const day = (raw: Day): Partial<Ticker> => ({
  last: Number(raw.last),
  high24h: Number(raw.high),
  low24h: Number(raw.low),
  volume24h: Number(raw.volume),
  change24h: change(Number(raw.last), Number(raw.open)),
})

/** Its channels by what we call them. */
const CHANNELS = {
  ticker: 'ticker',
  trades: 'matches',
  book: 'level2_batch',
} as const
type Channel = keyof typeof CHANNELS
type Wish = { channel: Channel; id: string }

const topic = (channel: Channel, of: Market, socket: string): Topic => ({
  name: `${channel}:${bookOf(of)}`,
  ask: { channel, id: bookOf(of) } satisfies Wish,
  socket,
})

const frame = (type: 'subscribe' | 'unsubscribe', wishes: Array<Wish>) => {
  const ids = (of: string) =>
    wishes.filter(({ channel }) => channel === of).map(({ id }) => id)
  return [
    JSON.stringify({
      type,
      channels: Object.entries(CHANNELS)
        .map(([channel, name]) => ({ name, product_ids: ids(channel) }))
        .filter(({ product_ids }) => product_ids.length > 0),
    }),
  ]
}

function read(said: any): Array<News> {
  const id: string = said.product_id
  switch (said.type) {
    case 'ticker': {
      const last = Number(said.price)
      return [
        {
          on: `ticker:${id}`,
          ticker: {
            last,
            bid: Number(said.best_bid),
            ask: Number(said.best_ask),
            high24h: Number(said.high_24h),
            low24h: Number(said.low_24h),
            volume24h: Number(said.volume_24h),
            change24h: change(last, Number(said.open_24h)),
            ts: Date.parse(said.time),
          },
        },
      ]
    }
    case 'match':
      return [{ on: `trades:${id}`, trades: [trade(said)] }]
    case 'snapshot':
      return [
        {
          on: `book:${id}`,
          book: {
            bids: said.bids.map(level),
            asks: said.asks.map(level),
            whole: true,
          },
        },
      ]
    case 'l2update': {
      const side = (name: string): Array<Level> =>
        said.changes
          .filter(([which]: [string]) => which === name)
          .map(([, price, size]: [string, string, string]) =>
            level([price, size]),
          )
      return [
        {
          on: `book:${id}`,
          book: {
            bids: side('buy'),
            asks: side('sell'),
            ts: Date.parse(said.time),
          },
        },
      ]
    }
    // What it says to every question, ours to keep the connection open too.
    case 'subscriptions':
      return ['pong']
    case 'error': {
      // It names the pair and not the channel. The others it took all the same.
      const reason: string = said.reason ?? said.message
      const [, wrong] = /^(\S+-\S+) is /.exec(reason) ?? []
      return wrong
        ? Object.keys(CHANNELS).map((channel) => ({
            on: `${channel}:${wrong}`,
            refused: reason,
            kind: 'unlisted' as const,
          }))
        : [{ lost: reason }]
    }
    default:
      return []
  }
}

const socket = (room: number) => ({
  url: () => 'wss://ws-feed.exchange.coinbase.com',
  // It has no ping. Leaving a channel nobody joined is answered with the list
  // of those we are in.
  ping: {
    everyMs: 20_000,
    frame: () => JSON.stringify({ type: 'unsubscribe', channels: ['status'] }),
  },
  room,
  perFrame: 100,
  pace: { frames: 20, perMs: 1_000 },
  join: (wishes: Array<Wish>) => frame('subscribe', wishes),
  leave: (wishes: Array<Wish>) => frame('unsubscribe', wishes),
  read,
})

const seconds = (ms: number): number => Math.floor(ms / 1_000)

export const coinbase: ExchangeFile = {
  id: 'coinbase',
  name: 'Coinbase',
  kinds: ['spot'],
  rest: () => PRICES,
  budget: { weight: 10, perMs: 1_000 },
  sockets: {
    prices: socket(200),
    // A whole book is up to a megabyte, and prices should not wait behind it.
    books: socket(10),
    account: coinbaseAccountSocket,
  },
  refusal,

  markets: (_, inPage) => [
    inPage
      ? get('', marketsInPage)
      : {
          to: `${BROKERAGE}/market/products?product_type=SPOT`,
          read: ({ products }: { products: Array<Product> }) =>
            products.map(market),
        },
  ],
  // A pair in USDC may be a book in dollars or its own, and only the list knows.
  guess: (base, quote, settle) =>
    settle || quote === 'USDC'
      ? null
      : {
          id: `${base}-${quote}`,
          kind: 'spot',
          base,
          quote,
          open: true,
          price: {},
          size: { step: '1' },
          contractSize: 1,
        },

  timeframes: TIMEFRAMES,
  folds: { '30m': '15m', '2h': '1h', '4h': '1h', '12h': '6h', '1w': '1d' },
  candlesPerAsk: CANDLES,
  pagesAreTime: true,
  candles: (of, every, { limit, before }) => {
    const span = SPAN_MS[every]
    const when =
      before === null
        ? `end=${seconds(Date.now())}`
        : `start=${seconds(before - limit * span)}&end=${seconds(before - span)}`
    return get(
      `/${bookOf(of)}/candles?granularity=${TIMEFRAMES[every]}&${when}`,
      (all: Array<RawCandle>) => all.map(candle).reverse(),
    )
  },

  ticker: (of) => get(`/${bookOf(of)}/stats`, day),
  tickers: () => ({
    asks: [get('/stats', (all) => all)],
    read: ([all]: [Record<string, { stats_24hour: Day }>]) =>
      Object.entries(all).flatMap(([id, { stats_24hour }]) => {
        const ticker = day(stats_24hour)
        const twin = id.replace(/-USD$/, '-USDC')
        return twin === id || twin in all
          ? [{ id, ticker }]
          : [id, twin].map((name) => ({ id: name, ticker }))
      }),
  }),
  watchTicker: (of) => ({ topics: [topic('ticker', of, 'prices')] }),

  trades: (of) =>
    get(`/${bookOf(of)}/trades?limit=100`, (all: Array<RawTrade>) =>
      // Two of the same moment have to keep their order.
      all.map(trade).reverse(),
    ),
  watchTrades: (of) => ({ topics: [topic('trades', of, 'prices')] }),

  book: (of) =>
    get(`/${bookOf(of)}/book?level=2`, ({ bids, asks }) => ({
      bids: bids.map(level),
      asks: asks.map(level),
      whole: true,
    })),
  watchBook: (of) => ({ topics: [topic('book', of, 'books')] }),

  account: coinbaseAccount,
}
