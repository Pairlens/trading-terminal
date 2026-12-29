// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Hyperliquid: perpetual futures on a chain of their own, settled in USDC.
 * Written from https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api
 *
 * What is not obvious about it:
 * - A topic for a coin it does not know closes the whole connection, without a
 *   word. The core only asks for markets out of the list, so keep it that way.
 * - Its ticker has no last trade. The price here is the middle between the best
 *   bid and ask, which is what its own site moves by, and the mark price for a
 *   market without orders.
 * - The best known book, `l2Book`, sends 20 levels only every few seconds.
 *   `l2` has them twice a second, as changes, packed.
 * - Its weeks begin on Thursday and its months are 30 days, both counted from
 *   1970.
 */

import { unpackText } from '../core/inflate'
import { SPAN_MS } from '../format'
import {
  accountNews,
  accountRefusal,
  hyperliquidAccount,
  info,
  isAboutKey,
} from './hyperliquid-account'
import type { ExchangeFile, News } from '../format'
import type { Candle, Level, Market, Ticker, Trade } from '../types'

type HlLevel = { px: string; sz: string }
type HlBook = {
  coin: string
  time: number
  levels: [Array<HlLevel>, Array<HlLevel>]
}
type HlChange = { p: string; s: string }
type HlDiff = {
  c: string
  t: number
  l: [Array<HlChange>, Array<HlChange>]
  r: [Array<number>, Array<number>]
}
type HlTrade = {
  coin: string
  side: 'A' | 'B'
  px: string
  sz: string
  time: number
  tid: number | string
}
type HlCandle = {
  t: number
  s: string
  i: string
  o: string
  h: string
  l: string
  c: string
  v: string
}
type HlContext = {
  markPx: string
  midPx: string | null
  oraclePx: string
  prevDayPx: string
  dayNtlVlm: string
  dayBaseVlm: string
  funding: string
  openInterest: string
}
type HlMeta = {
  universe: Array<{
    name: string
    szDecimals: number
    maxLeverage: number
    isDelisted?: boolean
    onlyIsolated?: boolean
  }>
}

const PERP_DECIMALS = 6
const HOUR_MS = 3_600_000

const level = ({ px, sz }: HlLevel): Level => [Number(px), Number(sz)]
const change = ({ p, s }: HlChange): Level => [Number(p), Number(s)]

const wholeBook = ({ levels, time }: HlBook) => ({
  whole: true,
  bids: levels[0].map(level),
  asks: levels[1].map(level),
  ts: time,
})

const candle = (raw: HlCandle): Candle => ({
  ts: raw.t,
  open: Number(raw.o),
  high: Number(raw.h),
  low: Number(raw.l),
  close: Number(raw.c),
  volume: Number(raw.v),
})

const trade = (raw: HlTrade): Trade => ({
  // Its number is only unique within a moment.
  id: `${raw.time}-${raw.tid}`,
  price: Number(raw.px),
  size: Number(raw.sz),
  side: raw.side === 'B' ? 'buy' : 'sell',
  ts: raw.time,
})

function ticker(raw: HlContext): Partial<Ticker> {
  const last = Number(raw.midPx ?? raw.markPx)
  const before = Number(raw.prevDayPx)
  return {
    last,
    change24h: before > 0 ? ((last - before) / before) * 100 : null,
    volume24h: Number(raw.dayBaseVlm),
    worth24h: Number(raw.dayNtlVlm),
    mark: Number(raw.markPx),
    index: Number(raw.oraclePx),
    funding: Number(raw.funding),
    openInterest: Number(raw.openInterest),
  }
}

const markets = ({ universe }: HlMeta): Array<Market> =>
  universe.map((raw, at) => ({
    id: raw.name,
    kind: 'perp',
    base: raw.name,
    quote: 'USDC',
    settle: 'USDC',
    open: !raw.isDelisted,
    price: { figures: 5, decimals: PERP_DECIMALS - raw.szDecimals },
    size: {
      step: (1 / 10 ** raw.szDecimals).toFixed(raw.szDecimals),
      minWorth: '10',
    },
    contractSize: 1,
    maxLeverage: raw.maxLeverage,
    own: { asset: at, onlyIsolated: raw.onlyIsolated ?? false },
  }))

const topic = (name: string, ask: Record<string, string>) => ({
  topics: [{ name, ask }],
})

const spell = (method: string) => (asks: Array<object>) =>
  asks.map((subscription) => JSON.stringify({ method, subscription }))

export const hyperliquid: ExchangeFile = {
  id: 'hyperliquid',
  name: 'Hyperliquid',
  kinds: ['perp'],
  rest: ({ paper }) =>
    paper
      ? 'https://api.hyperliquid-testnet.xyz'
      : 'https://api.hyperliquid.xyz',
  budget: { weight: 1200, perMs: 60_000 },

  sockets: {
    public: {
      url: ({ paper }) =>
        paper
          ? 'wss://api.hyperliquid-testnet.xyz/ws'
          : 'wss://api.hyperliquid.xyz/ws',
      // It hangs up after a minute without a word from us.
      ping: { everyMs: 20_000, frame: () => '{"method":"ping"}' },
      pace: { frames: 150, perMs: 5_000 },
      join: spell('subscribe'),
      leave: spell('unsubscribe'),
      read: ({ channel, data }): Array<News> => {
        switch (channel) {
          case 'pong':
            return ['pong']
          case 'l2': {
            if (data.s) {
              return [{ on: `l2:${data.s.coin}`, book: wholeBook(data.s) }]
            }
            const diff: HlDiff = data.u ?? JSON.parse(unpackText(data.c))
            return [
              {
                on: `l2:${diff.c}`,
                book: {
                  gone: diff.r,
                  bids: diff.l[0].map(change),
                  asks: diff.l[1].map(change),
                  ts: diff.t,
                },
              },
            ]
          }
          case 'trades':
            return data.length === 0
              ? []
              : [{ on: `trades:${data[0].coin}`, trades: data.map(trade) }]
          case 'candle':
            return [
              { on: `candle:${data.s}:${data.i}`, candles: [candle(data)] },
            ]
          case 'activeAssetCtx':
            return [{ on: `ctx:${data.coin}`, ticker: ticker(data.ctx) }]
          default:
            return accountNews(channel, data)
        }
      },
    },
  },

  refusal: (status, answer) => {
    // Its answer to a question about a coin it does not have.
    if (status === 200 && answer === null) return { kind: 'unlisted' }
    const said = accountRefusal(answer)
    if (said === null) return null
    if (/never placed, already canceled, or filled/i.test(said)) {
      return { kind: 'gone', said }
    }
    return { kind: isAboutKey(said) ? 'key' : 'refused', said }
  },

  markets: () => [info({ type: 'meta' }, 20, markets)],

  timeframes: {
    '1m': '1m',
    '3m': '3m',
    '5m': '5m',
    '15m': '15m',
    '30m': '30m',
    '1h': '1h',
    '2h': '2h',
    '4h': '4h',
    '8h': '8h',
    '12h': '12h',
    '1d': '1d',
    '3d': '3d',
    '1w': '1w',
    '1M': '1M',
  },
  // More than the last 5,000 of a kind it does not keep.
  candlesPerAsk: 5000,
  writesQuiet: true,
  candles: ({ id }, every, { limit, before }) => {
    const end = before === null ? Date.now() : before - 1
    return info(
      {
        type: 'candleSnapshot',
        req: {
          coin: id,
          interval: every,
          startTime: Math.max(0, end - limit * SPAN_MS[every]),
          endTime: end,
        },
      },
      20 + Math.ceil(limit / 60),
      (answer: Array<HlCandle>) => answer.map(candle),
    )
  },
  watchCandles: ({ id }, every) =>
    topic(`candle:${id}:${every}`, {
      type: 'candle',
      coin: id,
      interval: every,
    }),

  tickers: () => ({
    asks: [info({ type: 'metaAndAssetCtxs' }, 20, (answer) => answer)],
    read: ([[{ universe }, contexts]]: [[HlMeta, Array<HlContext>]]) =>
      universe.flatMap((raw, at) =>
        raw.isDelisted ? [] : [{ id: raw.name, ticker: ticker(contexts[at]) }],
      ),
  }),
  watchTicker: ({ id }) =>
    topic(`ctx:${id}`, { type: 'activeAssetCtx', coin: id }),

  trades: ({ id }) =>
    info({ type: 'recentTrades', coin: id }, 20, (answer: Array<HlTrade>) =>
      answer.map(trade),
    ),
  watchTrades: ({ id }) => topic(`trades:${id}`, { type: 'trades', coin: id }),

  book: ({ id }) => info({ type: 'l2Book', coin: id }, 2, wholeBook),
  watchBook: ({ id }) => topic(`l2:${id}`, { type: 'l2', c: id }),

  fundings: () => ({
    asks: [info({ type: 'metaAndAssetCtxs' }, 20, (answer) => answer)],
    read: ([[{ universe }, contexts]]: [[HlMeta, Array<HlContext>]]) => {
      const now = Date.now()
      const nextAt = (Math.floor(now / HOUR_MS) + 1) * HOUR_MS
      return universe.flatMap((raw, at) =>
        raw.isDelisted
          ? []
          : [
              {
                id: raw.name,
                rate: Number(contexts[at].funding),
                everyHours: 1,
                nextAt,
                mark: Number(contexts[at].markPx),
                index: Number(contexts[at].oraclePx),
                ts: now,
              },
            ],
      )
    },
  }),
  pastFundingsPerAsk: 500,
  pastFundings: ({ id }, { limit, before }) => {
    const end = before === null ? Date.now() : before - 1
    return info(
      {
        type: 'fundingHistory',
        coin: id,
        startTime: end - limit * HOUR_MS,
        endTime: end,
      },
      20 + Math.ceil(limit / 20),
      (answer: Array<{ fundingRate: string; time: number }>) =>
        answer.map(({ fundingRate, time }) => ({
          rate: Number(fundingRate),
          ts: time,
        })),
    )
  },

  account: hyperliquidAccount,
}
