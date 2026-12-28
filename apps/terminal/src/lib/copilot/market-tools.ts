// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { tool } from 'ai'
import { z } from 'zod'
import {
  computeSignalsWithRegime,
  findRecentSignal,
} from '@pairlens/strategy-engine'
import {
  isCurrentTarget,
  summarizeCandles,
  timeframeSchema,
  toNewestFirst,
  toOldestFirst,
} from './tool-deps'
import { readTarget } from './read-target'
import type { CopilotCandle, CopilotToolDeps } from './tool-deps'
import type { Candle } from '@pairlens/shared/types'
import { LOOK_BACK } from '@/lib/indicators/indicator-now'
import { readIndicator } from '@/lib/indicators/read-indicator'

// ---------------------------------------------------------------------------
// Phase 1 — "give it sight": real market-data reads for ANY pair / timeframe /
// market, plus order book, multi-timeframe confluence, compare, and discovery.
// All execute in the transport and return data.
// ---------------------------------------------------------------------------

/** What one question needs, and no more than a model can keep apart. */
const MOST_INDICATORS = 8
/** Enough to see a cross or a turn. */
const INDICATOR_VALUES = 12

const NO_PROVIDER =
  'Market data provider unavailable — only the current on-screen pair can be read right now.'

/** Load candles for a target, preferring live context, else fetching history. */
async function loadCandles(
  deps: CopilotToolDeps,
  target: { market: string; pair: string; timeframe: string },
  limit: number,
): Promise<Array<CopilotCandle>> {
  if (isCurrentTarget(deps, target)) {
    const ctx = deps.getCtx()
    if (ctx?.candles && ctx.candles.length > 0) return ctx.candles
  }
  const md = deps.getMarketData()
  if (!md) throw new Error(NO_PROVIDER)
  const candles = await md.fetchHistory(
    target.market,
    target.pair,
    target.timeframe,
    limit,
  )
  return candles ?? []
}

function computeSignal(candles: Array<CopilotCandle>) {
  const oldest = toOldestFirst(candles) as unknown as Array<Candle>
  const [regime, signal] = computeSignalsWithRegime(oldest)
  const recent = signal ? null : findRecentSignal(oldest, 40)
  return { regime, signal: signal ?? recent ?? null }
}

const DAY_MS = 86_400_000

/**
 * A ticker out of candles, where nobody has the live one: the last day, the
 * way an exchange counts it, or as much of a day as the candles hold.
 */
function tickerFromCandles(candles: Array<CopilotCandle>) {
  const newest = toNewestFirst(candles)
  if (newest.length === 0) return null
  const { ts: now, close: last } = newest[0]
  const before = newest.findIndex(({ ts }) => ts <= now - DAY_MS)
  const day = before > 0 ? newest.slice(0, before) : newest
  const first = day[day.length - 1]
  const then = before > 0 ? newest[before].close : first.open
  return {
    last,
    change: last - then,
    changePct: then ? ((last - then) / then) * 100 : 0,
    high: Math.max(...day.map((c) => c.high)),
    low: Math.min(...day.map((c) => c.low)),
    volume: day.reduce((s, c) => s + c.volume, 0),
    since: new Date(first.ts).toISOString(),
    note: 'Read just now, from candles. Change, high, low and volume are since `since`.',
  }
}

/** Subscribe, capture the first order-book snapshot, unsubscribe. */
function fetchOrderbookSnapshot(
  deps: CopilotToolDeps,
  market: string,
  pair: string,
  timeoutMs = 4000,
): Promise<{
  bids: Array<[number, number]>
  asks: Array<[number, number]>
  ts?: number
} | null> {
  const md = deps.getMarketData()
  if (!md) return Promise.resolve(null)
  return new Promise((resolve) => {
    let done = false
    let unsub: (() => void) | null = null
    const finish = (
      value: {
        bids: Array<[number, number]>
        asks: Array<[number, number]>
        ts?: number
      } | null,
    ) => {
      if (done) return
      done = true
      clearTimeout(timer)
      // Defer unsub so a synchronous replay doesn't unsub before assignment.
      setTimeout(() => unsub?.(), 0)
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    try {
      unsub = md.subscribeOrderbook(market, pair, (data) => {
        const d = data as {
          type?: string
          bids?: Array<[number, number]>
          asks?: Array<[number, number]>
          ts?: number
        }
        if (d && (d.bids?.length || d.asks?.length)) {
          finish({ bids: d.bids ?? [], asks: d.asks ?? [], ts: d.ts })
        }
      })
    } catch {
      finish(null)
    }
  })
}

/**
 * Subscribe, capture the venue's opening replay of the tape, unsubscribe.
 *
 * The FIRST frame after a subscribe is the venue's own backlog rather than a
 * single live print, which is the whole reason this is worth a tool: one
 * subscribe buys the recent tape, and waiting for live prints would make a
 * quiet market indistinguishable from a venue with no feed.
 */
function fetchTradesSnapshot(
  deps: CopilotToolDeps,
  market: string,
  pair: string,
  timeoutMs = 4000,
): Promise<Array<Record<string, unknown>> | null> {
  const md = deps.getMarketData()
  const subscribe = md?.subscribeTrades
  if (!md || !subscribe) return Promise.resolve(null)
  return new Promise((resolve) => {
    let done = false
    let unsub: (() => void) | null = null
    const finish = (value: Array<Record<string, unknown>> | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      setTimeout(() => unsub?.(), 0)
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    try {
      unsub = subscribe(market, pair, (data) => {
        const frame = data as
          | { trades?: Array<Record<string, unknown>> }
          | Array<Record<string, unknown>>
        const trades = Array.isArray(frame) ? frame : (frame?.trades ?? [])
        if (trades.length > 0) finish(trades)
      })
    } catch {
      finish(null)
    }
  })
}

export function buildMarketTools(deps: CopilotToolDeps) {
  return {
    get_market_snapshot: tool({
      description:
        'Get a full market snapshot for ANY pair/timeframe: candle summary (SMA 20/50/200, ATR14, trend), a derived/live ticker, and the latest strategy signal + regime. Defaults to the on-screen pair when args are omitted.',
      inputSchema: z.object({
        market: z
          .string()
          .optional()
          .describe('Exchange id, e.g. okx, binance'),
        pair: z.string().optional().describe('Trading pair, e.g. BTC-USDT'),
        timeframe: timeframeSchema.optional(),
      }),
      execute: async (args) => {
        const target = readTarget(deps, args)
        try {
          const candles = await loadCandles(deps, target, 300)
          const current = isCurrentTarget(deps, target)
          const ctx = deps.getCtx()
          const { regime, signal } = computeSignal(candles)
          return {
            target,
            candles: summarizeCandles(candles),
            ticker:
              current && ctx?.ticker ? ctx.ticker : tickerFromCandles(candles),
            regime,
            latestSignal: signal,
          }
        } catch (err) {
          return {
            target,
            error: err instanceof Error ? err.message : String(err),
          }
        }
      },
    }),

    get_candles: tool({
      description:
        'Get OHLCV candle data for any pair/timeframe, and any indicator computed on it (RSI, EMA, MACD, BollingerBands: all the chart has, and the ones the user wrote in Python, by title), without touching the chart. Returns an aggregate summary plus the most recent candles and indicator values, the newest first. The newest candle is usually still open, so its values can still change.',
      inputSchema: z.object({
        market: z.string().optional(),
        pair: z.string().optional(),
        timeframe: timeframeSchema.optional(),
        limit: z.number().int().min(20).max(1000).optional().default(300),
        indicators: z
          .array(
            z.object({
              type: z.string().describe('RSI, EMA, or the title of a script'),
              period: z.number().int().min(1).max(500).optional(),
              params: z
                .record(
                  z.string(),
                  z.union([z.string(), z.number(), z.boolean()]),
                )
                .optional()
                .describe('Any other setting. Defaults when left out.'),
            }),
          )
          .max(MOST_INDICATORS)
          .optional(),
      }),
      execute: async ({ indicators = [], ...args }) => {
        const target = readTarget(deps, args)
        // An average over 200 candles needs more than 200 to settle.
        const wanted = Math.max(
          args.limit ?? 300,
          indicators.length > 0 ? LOOK_BACK : 0,
        )
        try {
          const candles = await loadCandles(deps, target, wanted)
          const newest = toNewestFirst(candles)
          const bars = toOldestFirst(candles)
          return {
            target,
            summary: summarizeCandles(candles),
            recentCandles: newest.slice(0, 30),
            ...(indicators.length > 0
              ? {
                  indicators: await Promise.all(
                    indicators.map((one) =>
                      readIndicator(one, bars, target, INDICATOR_VALUES),
                    ),
                  ),
                }
              : {}),
          }
        } catch (err) {
          return {
            target,
            error: err instanceof Error ? err.message : String(err),
          }
        }
      },
    }),

    get_ticker: tool({
      description:
        'Get the current price of any pair, with its change, high, low and volume over the last 24 hours.',
      inputSchema: z.object({
        market: z.string().optional(),
        pair: z.string().optional(),
      }),
      execute: async (args) => {
        const target = readTarget(deps, { ...args, timeframe: undefined })
        if (isCurrentTarget(deps, { ...target })) {
          const ctx = deps.getCtx()
          if (ctx?.ticker) return { target, ticker: ctx.ticker }
        }
        try {
          // By the hour, whatever the chart is on: a day of it, and for a share
          // the session before the last one.
          const hourly = { ...target, timeframe: '1h' }
          const candles = await loadCandles(deps, hourly, 60)
          return { target: hourly, ticker: tickerFromCandles(candles) }
        } catch (err) {
          return {
            target,
            error: err instanceof Error ? err.message : String(err),
          }
        }
      },
    }),

    get_signals: tool({
      description:
        'Compute the deterministic strategy signal (breakout / EMA pullback / mean reversion) and market regime for any pair/timeframe.',
      inputSchema: z.object({
        market: z.string().optional(),
        pair: z.string().optional(),
        timeframe: timeframeSchema.optional(),
      }),
      execute: async (args) => {
        const target = readTarget(deps, args)
        try {
          const candles = await loadCandles(deps, target, 300)
          const { regime, signal } = computeSignal(candles)
          return { target, regime, signal }
        } catch (err) {
          return {
            target,
            error: err instanceof Error ? err.message : String(err),
          }
        }
      },
    }),

    get_orderbook: tool({
      description:
        'Get a live order-book snapshot (top bids/asks) with spread and bid/ask imbalance for liquidity analysis. Some venues (many DEXs) provide no order book.',
      inputSchema: z.object({
        market: z.string().optional(),
        pair: z.string().optional(),
        depth: z.number().int().min(1).max(50).optional().default(15),
      }),
      execute: async (args) => {
        const target = readTarget(deps, { ...args, timeframe: undefined })
        const snap = await fetchOrderbookSnapshot(
          deps,
          target.market,
          target.pair,
        )
        if (!snap || (!snap.bids.length && !snap.asks.length)) {
          return {
            target,
            available: false,
            message: 'No order book is available for this market.',
          }
        }
        const depth = args.depth ?? 15
        const bids = snap.bids.slice(0, depth)
        const asks = snap.asks.slice(0, depth)
        const bestBid = bids[0]?.[0] ?? null
        const bestAsk = asks[0]?.[0] ?? null
        const bidVol = bids.reduce((s, [, v]) => s + v, 0)
        const askVol = asks.reduce((s, [, v]) => s + v, 0)
        const totalVol = bidVol + askVol
        return {
          target,
          available: true,
          bestBid,
          bestAsk,
          spread: bestBid != null && bestAsk != null ? bestAsk - bestBid : null,
          spreadPct:
            bestBid != null && bestAsk != null && bestBid > 0
              ? ((bestAsk - bestBid) / bestBid) * 100
              : null,
          bidVolume: bidVol,
          askVolume: askVol,
          imbalance: totalVol > 0 ? (bidVol - askVol) / totalVol : 0,
          bids,
          asks,
        }
      },
    }),

    get_recent_trades: tool({
      description:
        'The live tape: recent public trades for a pair, with size, side and time, plus the buy/sell split across the window. Reads what actually printed, which candles cannot tell you: whether a move was one block or a thousand small fills. Not every venue publishes a trade feed.',
      inputSchema: z.object({
        market: z.string().optional(),
        pair: z.string().optional(),
        limit: z.number().int().min(5).max(200).optional().default(50),
      }),
      execute: async (args) => {
        const target = readTarget(deps, { ...args, timeframe: undefined })
        const trades = await fetchTradesSnapshot(
          deps,
          target.market,
          target.pair,
        )
        if (!trades || trades.length === 0) {
          return {
            target,
            available: false,
            message:
              'No trade feed for this market, or nothing has printed yet. Some venues publish no public tape.',
          }
        }
        const limit = args.limit ?? 50
        const newest = [...trades]
          .sort((a, b) => Number(b.ts ?? 0) - Number(a.ts ?? 0))
          .slice(0, limit)

        let buyVolume = 0
        let sellVolume = 0
        for (const trade of newest) {
          const size = Number(trade.size ?? trade.amount ?? 0)
          if (!Number.isFinite(size)) continue
          if (trade.side === 'sell') sellVolume += size
          else buyVolume += size
        }
        const total = buyVolume + sellVolume

        return {
          target,
          available: true,
          count: newest.length,
          buyVolume,
          sellVolume,
          // Positive means buyers lifted more than sellers hit, on the side
          // the venue reports. Coinbase reports the MAKER side, so on that
          // venue the sign reads inverted against every other tape.
          takerImbalance: total > 0 ? (buyVolume - sellVolume) / total : 0,
          trades: newest,
        }
      },
    }),

    get_multi_timeframe: tool({
      description:
        'Analyze a pair across several timeframes at once to gauge confluence. Returns trend, regime and signal per timeframe.',
      inputSchema: z.object({
        market: z.string().optional(),
        pair: z.string().optional(),
        timeframes: z
          .array(timeframeSchema)
          .min(1)
          .max(6)
          .optional()
          .describe('Defaults to 15m, 1h, 4h, 1d'),
      }),
      execute: async (args) => {
        const base = readTarget(deps, args)
        const tfs = args.timeframes ?? ['15m', '1h', '4h', '1d']
        const results = await Promise.all(
          tfs.map(async (tf) => {
            try {
              const candles = await loadCandles(
                deps,
                { ...base, timeframe: tf },
                300,
              )
              const summary = summarizeCandles(candles)
              const { regime, signal } = computeSignal(candles)
              return {
                timeframe: tf,
                trend: summary.shortTermTrend,
                latestPrice: summary.latestPrice,
                regime,
                signal,
              }
            } catch (err) {
              return {
                timeframe: tf,
                error: err instanceof Error ? err.message : String(err),
              }
            }
          }),
        )
        return { market: base.market, pair: base.pair, timeframes: results }
      },
    }),

    compare_pairs: tool({
      description:
        'Compare multiple pairs on one timeframe by percentage change over a lookback window and trend, to rank relative strength. They can be of different kinds and on different exchanges, e.g. ["AAPL","BTC-USDT"]: leave market out and each is read where it trades.',
      inputSchema: z.object({
        market: z.string().optional(),
        pairs: z
          .array(z.string())
          .min(2)
          .max(8)
          .describe(
            'Pairs to compare, e.g. ["BTC-USDT","ETH-USDT","SOL-USDT"]',
          ),
        timeframe: timeframeSchema.optional(),
        lookback: z
          .number()
          .int()
          .min(2)
          .max(500)
          .optional()
          .default(24)
          .describe('Number of candles to measure change over'),
      }),
      execute: async (args) => {
        const { market, lookback = 24 } = args
        const timeframe =
          args.timeframe ?? readTarget(deps, { market }).timeframe
        const read = await Promise.all(
          args.pairs.map(async (pair) => {
            const target = readTarget(deps, { market, pair, timeframe })
            const who = { pair: target.pair, market: target.market }
            try {
              const candles = await loadCandles(deps, target, lookback + 5)
              return { who, newest: toNewestFirst(candles) }
            } catch (err) {
              const error = err instanceof Error ? err.message : String(err)
              return { who, newest: [], error }
            }
          }),
        )
        // A share has no candles for the night, so 24 of its hours are four
        // days and 24 of a coin's are one. All of them start where the last
        // one does that has them all.
        const start = Math.max(
          ...read.flatMap(({ newest }) =>
            newest.length > lookback ? [newest[lookback].ts] : [],
          ),
        )
        const rows = read.map(({ who, newest, error }) => {
          if (newest.length < 2)
            return { ...who, error: error ?? 'insufficient data' }
          const [{ close: last }] = newest
          const past =
            newest.find(({ ts }) => ts <= start) ?? newest[newest.length - 1]
          const summary = summarizeCandles(newest)
          return {
            ...who,
            lastPrice: last,
            changePct: past.close
              ? ((last - past.close) / past.close) * 100
              : 0,
            since: new Date(past.ts).toISOString(),
            trend: summary.shortTermTrend,
            atr14Pct: summary.volatility?.atr14Pct ?? null,
          }
        })
        const pctOf = (row: (typeof rows)[number]): number =>
          'changePct' in row ? row.changePct : -Infinity
        const ranked = rows.sort((a, b) => pctOf(b) - pctOf(a))
        return { timeframe, lookback, ranked }
      },
    }),

    list_markets: tool({
      description:
        'List the exchanges/markets currently available in this session, with their asset classes, supported timeframes and capabilities (read/trade/orderbook).',
      inputSchema: z.object({}),
      execute: async () => {
        const md = deps.getMarketData()
        if (!md) return { markets: [], message: NO_PROVIDER }
        return {
          markets: md.availableMarkets.map((m) => ({
            market: m.marketId,
            name: m.displayName ?? m.marketId,
            assetClasses: m.assetClasses ?? [],
            timeframes: md.getTimeframes(m.marketId),
            capabilities: md.getCapabilities(m.marketId),
          })),
        }
      },
    }),

    search_instruments: tool({
      description:
        'Search for tradeable instruments/pairs by name or symbol across the active venues (finds long-tail tokens and new listings).',
      inputSchema: z.object({
        query: z
          .string()
          .min(1)
          .describe('Symbol or name fragment, e.g. "sol"'),
        market: z.string().optional(),
      }),
      execute: async (args) => {
        const market = (
          args.market ??
          deps.getContextInfo().market ??
          ''
        ).toLowerCase()
        try {
          let page: unknown
          try {
            page = await deps.pluginManager.execute(
              'market-data:discovery:search',
              { query: args.query },
              { market },
            )
          } catch {
            page = await deps.pluginManager.execute(
              'market-data:discovery',
              { q: args.query, limit: 25 },
              { market },
            )
          }
          const items =
            (page as { items?: Array<Record<string, unknown>> })?.items ?? []
          return {
            query: args.query,
            count: items.length,
            instruments: items.slice(0, 25),
          }
        } catch (err) {
          return {
            query: args.query,
            instruments: [],
            error:
              err instanceof Error
                ? err.message
                : 'Instrument discovery is not available.',
          }
        }
      },
    }),
  }
}
