// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * HTX, once called Huobi, for coins.
 * Written from https://www.htx.com/en-us/opend/newApiPages/ and
 * https://huobiapi.github.io/docs/spot/v1/en/
 *
 * What is not obvious about it:
 * - Three generations of its API stand next to each other. What is asked comes
 *   from the oldest one, which a web page may read. What is listened to comes
 *   from the newest one, whose books say what they follow on.
 * - The lists of the older ones leave out pairs that do trade, such as LTC-USDT.
 *   The newest one has them all, and only the app may read it.
 * - Its practice site knows the newest one and nothing else.
 * - Every word on its connections is a gzip file.
 * - Its days begin at 16:00 UTC, midnight in Hong Kong.
 * - A question about the past that reaches back before 2014, or over more than a
 *   thousand candles, is refused.
 */

import { SPAN_MS } from '../format'
import { htxAccount, htxAccountNews } from './htx-account'
import { htxUnifiedNews } from './htx-unified'
import {
  above0,
  get,
  homeOf,
  idOf,
  momentOf,
  nameOf,
  newName,
  newSocket,
  oldSocket,
  plain,
  refusal,
} from './htx-shared'
import type { Arg } from './htx-shared'
import type { Ask, BookNews, ExchangeFile, Stream } from '../format'
import type { Candle, Level, Market, Ticker, Timeframe, Trade } from '../types'

type HtxMarket = {
  instId: string
  baseCcy: string
  quoteCcy: string
  tickSz: string
  lotSz: string
  /** In money. */
  minSz: string
  maxLmtSz: string
  state: string
}
/** The same from the older list, which has its own short words for all of it. */
type HtxOldMarket = {
  symbol: string
  bc: string
  qc: string
  /** How many digits a price has, and an amount. */
  pp: number
  ap: number
  minov: string
  lomaxoa: string
  state: string
}
type HtxTicker = {
  last: string
  bidPx: string
  askPx: string
  open24h: string
  high24h: string
  low24h: string
  vol24h: string
  volCcy24h: string
  ts: string
}
type HtxDay = {
  open: number
  high: number
  low: number
  close: number
  amount: number
  /** In money. */
  vol: number
}
type HtxTrade = {
  tradeId: string
  px: string
  sz: string
  side: 'buy' | 'sell'
  ts: string
}
type HtxOldTrade = {
  'trade-id': string
  price: number
  amount: number
  direction: 'buy' | 'sell'
  ts: number
}
type HtxLevels = Array<[price: string | number, size: string | number]>
type HtxBook = {
  bids: HtxLevels
  asks: HtxLevels
  ts: string
  seqId: number
  /** The number of the message before this one. */
  prevSeqId: number
}
type HtxRow = [
  /** In seconds. */
  start: string,
  open: string,
  high: string,
  low: string,
  close: string,
  trades: string,
  coins: string,
  ...rest: Array<string>,
]
type HtxBar = HtxDay & { id: number }

// Reading

const market = (raw: HtxMarket): Market => ({
  id: idOf(raw.instId),
  kind: 'spot',
  base: raw.baseCcy.toUpperCase(),
  quote: raw.quoteCcy.toUpperCase(),
  open: raw.state === 'live',
  price: { step: plain(raw.tickSz) },
  size: {
    step: plain(raw.lotSz),
    max: plain(raw.maxLmtSz),
    minWorth: plain(raw.minSz),
  },
  contractSize: 1,
  own: { name: raw.instId },
})

/** One of the last digit it takes: 0.01 for two of them. */
const stepOf = (digits: number): string =>
  digits > 0 ? `0.${'0'.repeat(digits - 1)}1` : '1'

const oldMarket = (raw: HtxOldMarket): Market =>
  market({
    instId: `${raw.bc}-${raw.qc}`.toUpperCase(),
    baseCcy: raw.bc,
    quoteCcy: raw.qc,
    tickSz: stepOf(raw.pp),
    lotSz: stepOf(raw.ap),
    minSz: raw.minov,
    maxLmtSz: raw.lomaxoa,
    state: raw.state === 'online' ? 'live' : raw.state,
  })

const changeOf = (last: string | number, before: string | number) =>
  Number(before) > 0 ? (Number(last) / Number(before) - 1) * 100 : null

const ticker = (raw: HtxTicker): Partial<Ticker> => ({
  last: Number(raw.last),
  bid: above0(raw.bidPx),
  ask: above0(raw.askPx),
  high24h: above0(raw.high24h),
  low24h: above0(raw.low24h),
  change24h: changeOf(raw.last, raw.open24h),
  volume24h: Number(raw.vol24h),
  worth24h: Number(raw.volCcy24h),
  ts: momentOf(raw.ts),
})

const day = (raw: HtxDay, bid: number, ask: number): Partial<Ticker> => ({
  last: raw.close,
  bid: above0(bid),
  ask: above0(ask),
  high24h: above0(raw.high),
  low24h: above0(raw.low),
  change24h: changeOf(raw.close, raw.open),
  volume24h: raw.amount,
  worth24h: raw.vol,
})

const trade = (raw: HtxTrade): Trade => ({
  id: raw.tradeId,
  price: Number(raw.px),
  size: Number(raw.sz),
  side: raw.side,
  ts: momentOf(raw.ts),
})

const oldTrade = (raw: HtxOldTrade): Trade => ({
  id: String(raw['trade-id']),
  price: raw.price,
  size: raw.amount,
  side: raw.direction,
  ts: raw.ts,
})

const row = ([start, open, high, low, close, , volume]: HtxRow): Candle => ({
  ts: Number(start) * 1_000,
  open: Number(open),
  high: Number(high),
  low: Number(low),
  close: Number(close),
  volume: Number(volume),
})

const bar = (raw: HtxBar): Candle => ({
  ts: raw.id * 1_000,
  open: raw.open,
  high: raw.high,
  low: raw.low,
  close: raw.close,
  volume: raw.amount,
})

const levels = (all: HtxLevels): Array<Level> =>
  all.map(([price, size]) => [Number(price), Number(size)])

const book = (raw: Pick<HtxBook, 'bids' | 'asks' | 'ts'>, whole = true) => ({
  whole,
  bids: levels(raw.bids),
  asks: levels(raw.asks),
  ts: momentOf(raw.ts),
})

// Questions

const TIMEFRAMES: Record<Timeframe, string> = {
  '1m': '1min',
  '3m': '3min',
  '5m': '5min',
  '15m': '15min',
  '30m': '30min',
  '1h': '60min',
  '2h': '2hour',
  '4h': '4hour',
  '6h': '6hour',
  '8h': '8hour',
  '12h': '12hour',
  '1d': '1day',
  '3d': '3day',
  '1w': '1week',
  '1M': '1mon',
}
/** 1h is 1H in the newest generation, and 1d is 1D. */
const barOf = (every: Timeframe): string =>
  every.endsWith('m') ? every : every.toUpperCase()

/** HTX opened in 2013 and refuses to look further back, in seconds. */
const FIRST = 1_400_000_000

const MOST_CANDLES = 1_000

/** Some of the oldest answers have what was asked for next to `data`. */
const getAll = <T>(
  path: string,
  symbol: string,
  read: (answer: any) => T,
  about = {},
): Ask<T> => ({ to: get(path, { symbol, ...about }, () => null).to, read })

/** The same from the newest generation, which goes by its own names. */
const getNew = <T>(
  path: string,
  of: Market,
  read: (all: Array<any>) => T,
  about = {},
) => get(`/api/v6/market/${path}`, { instId: newName(of), ...about }, read)

const askNewTrades = (of: Market) =>
  getNew('trades', of, (all) => all.map(trade), { limit: 100 })

const askTrades = (symbol: string) =>
  get(
    '/market/history/trade',
    { symbol, size: 100 },
    (all: Array<{ data: Array<HtxOldTrade> }>) =>
      all.flatMap(({ data }) => data.map(oldTrade)),
  )

// Streams

const hear = (channel: string, of: Market, socket: string): Stream<never> => {
  const arg: Arg = { channel, instId: newName(of) }
  return { topics: [{ name: nameOf(arg), ask: arg, socket }] }
}

export const htx: ExchangeFile = {
  id: 'htx',
  name: 'HTX',
  kinds: ['spot'],
  rest: homeOf,
  // Prices may be asked 100 times a second, and most of an account ten times.
  budget: { weight: 20, perMs: 1_000 },
  refusal,
  sockets: {
    prices: newSocket('public/market', ({ arg: { channel }, data }, on) => {
      if (channel === 'tickers') {
        return data.map((raw) => ({ on, ticker: ticker(raw) }))
      }
      return [
        channel === 'trades-all'
          ? { on, trades: data.map(trade) }
          : { on, candles: data.map(row) },
      ]
    }),
    books: newSocket('public/depth', ({ action, data }, on) =>
      data.map((raw: HtxBook) => {
        const whole = action === 'snapshot'
        const news: BookNews = {
          ...book(raw, whole),
          seq: raw.seqId,
          ...(whole ? {} : { after: raw.prevSeqId }),
        }
        return { on, book: news }
      }),
    ),
    account: oldSocket(htxAccountNews),
    unified: newSocket('private/business', htxUnifiedNews),
  },

  markets: (_, inPage) => [
    inPage
      ? get('/v1/settings/common/market-symbols', {}, (all) =>
          all.map(oldMarket),
        )
      : get('/api/v6/public/instruments', { instType: 'SPOT' }, (all) =>
          all.map(market),
        ),
  ],
  guess: (base, quote, settle) =>
    settle
      ? null
      : {
          id: `${base}${quote}`.toLowerCase(),
          kind: 'spot',
          base,
          quote,
          open: true,
          price: {},
          size: { step: '1' },
          contractSize: 1,
          own: { name: `${base}-${quote}` },
        },

  timeframes: TIMEFRAMES,
  daysBegin: 16 * SPAN_MS['1h'],
  candlesPerAsk: MOST_CANDLES,
  writesQuiet: true,
  candles: ({ id: symbol }, every, { limit, before }) => {
    const about = { symbol, period: TIMEFRAMES[every] }
    const read = (all: Array<HtxBar>) => all.map(bar)
    if (before === null) {
      return get('/market/history/kline', { ...about, size: limit }, read)
    }
    // Both of them count, and the last one has to begin before then.
    const to = Math.ceil(before / 1_000) - 1
    if (to <= FIRST) return null
    const from = Math.max(FIRST, to - (limit * SPAN_MS[every]) / 1_000 + 1)
    return get('/market/history/candles', { ...about, from, to }, read)
  },
  watchCandles: (of, every) => hear(`candle${barOf(every)}`, of, 'prices'),

  ticker: ({ id }) =>
    getAll('/market/detail/merged', id, ({ tick, ts }) => ({
      ...day(tick, tick.bid?.[0], tick.ask?.[0]),
      ts,
    })),
  tickers: () => ({
    asks: [get('/market/tickers', {}, (all) => all)],
    read: ([all]: [
      Array<HtxDay & { symbol: string; bid: number; ask: number }>,
    ]) =>
      all.map((raw) => ({
        id: raw.symbol,
        ticker: day(raw, raw.bid, raw.ask),
      })),
  }),
  watchTicker: (of) => hear('tickers', of, 'prices'),

  trades: ({ id }) => askTrades(id),
  watchTrades: (of) => ({
    ...hear('trades-all', of, 'prices'),
    first: askTrades(of.id),
  }),

  book: ({ id }) =>
    getAll(
      '/market/depth',
      id,
      ({ tick, ts }) => ({
        whole: true,
        bids: levels(tick.bids),
        asks: levels(tick.asks),
        ts,
      }),
      { type: 'step0' },
    ),
  watchBook: (of) => hear('books400-l2', of, 'books'),

  account: htxAccount,

  atPractice: {
    candlesPerAsk: 100,
    candles: (of, every, { limit, before }) =>
      getNew('candles', of, (all) => all.map(row), {
        bar: barOf(every),
        limit,
        after: before === null ? undefined : Math.ceil(before / 1_000),
      }),
    ticker: (of) => getNew('ticker', of, ([raw]) => ticker(raw)),
    tickers: () => ({
      asks: [get('/api/v6/market/tickers', { instType: 'SPOT' }, (all) => all)],
      read: ([all]: [Array<HtxTicker & { instId: string }>]) =>
        all.map((raw) => ({ id: idOf(raw.instId), ticker: ticker(raw) })),
    }),
    trades: askNewTrades,
    watchTrades: (of) => ({
      ...hear('trades-all', of, 'prices'),
      first: askNewTrades(of),
    }),
    book: (of) => getNew('books', of, ([raw]) => book(raw), { sz: 400 }),
  },
}
