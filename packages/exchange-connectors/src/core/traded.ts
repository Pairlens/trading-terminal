// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Candles for an exchange that streams none: made of its trades, on top of what
 * its history says.
 *
 * History always has the last word. A trade can get lost on its way, and one
 * that comes in while history is being asked for may be in the answer or not.
 * So a candle that is over is asked for once more, and what we added up ourselves
 * only stands until then.
 *
 * Where history is of prices and not of trades (`watchPrices`) it is the other
 * way round for how high and how low a candle went: history only looks now and
 * then, and we heard every price.
 */

import { isExchangeError, mayPass } from '../errors'
import { SPAN_MS } from '../format'
import { CandleBuffer } from './candle-buffer'
import {
  HISTORY,
  KEPT_CANDLES,
  clock,
  fuller,
  keepAsking,
  listen,
  quietBetween,
  readTrades,
  startOf,
} from './watch'
import type { News, PriceTick } from '../format'
import type { Candle, CandleNews, Market, Timeframe, Trade } from '../types'
import type { Deps, Source } from './watch'

/** How long an exchange gets to write down the candle that just ended. */
export const SETTLE_MS = 2_500

/** Two sizes together, without the dust that floating point leaves behind. */
const plus = (a: number, b: number): number => Number((a + b).toPrecision(14))

const grown = (bar: Candle, { price, size }: Trade): Candle => ({
  ...bar,
  high: Math.max(bar.high, price),
  low: Math.min(bar.low, price),
  close: price,
  volume: plus(bar.volume, size),
})

/** What two looks at the prices of one candle saw. It ends where `later` does. */
const together = (earlier: Candle, later: Candle): Candle => ({
  ...later,
  open: earlier.open,
  high: Math.max(earlier.high, later.high),
  low: Math.min(earlier.low, later.low),
})

/** A price as a trade of nothing, which adds up to a candle all the same. */
const asTrade = ({ price, ts }: PriceTick): Trade => ({
  id: '',
  price,
  size: 0,
  side: 'buy',
  ts,
})

/**
 * What a candle does not know yet of the trades that came in while it was asked
 * for. It closes at the price of the last one it counted.
 */
export function after(
  bar: Candle,
  trades: Array<Trade>,
  span: Timeframe,
): Array<Trade> {
  let first = trades.length
  while (first > 0) {
    const { price, ts } = trades[first - 1]
    if (price === bar.close && startOf(ts, span) === bar.ts) break
    first--
  }
  return trades.slice(first)
}

const same = (a: Candle, b: Candle): boolean =>
  a.open === b.open &&
  a.high === b.high &&
  a.low === b.low &&
  a.close === b.close &&
  a.volume === b.volume

export function tradedSource(
  deps: Deps,
  market: Market,
  timeframe: Timeframe,
  history: (limit: number) => Promise<Array<Candle>>,
  wanted = HISTORY,
): Source<CandleNews> {
  const { watchPrices, watchTrades } = deps.file
  const stream = (watchPrices ?? watchTrades)?.(market)
  const tradesIn = (news: Exclude<News, string>): Array<Trade> | null => {
    if (watchPrices) return 'prices' in news ? news.prices.map(asTrade) : null
    return 'trades' in news ? readTrades(news.trades, market) : null
  }
  const most = Math.max(KEPT_CANDLES, wanted)
  const buffer = new CandleBuffer(most)
  const span = SPAN_MS[timeframe]
  /** History is in, so what is here is whole. */
  let whole = false
  /** The trades that came in while history was on its way. */
  let held: Array<Trade> | null = []
  /** The last candle that history had when it was over. */
  let settled = 0

  /** The candles these trades change. One from before the last is too late. */
  const count = (trades: Array<Trade>): Array<Candle> => {
    const changed = new Map<number, Candle>()
    for (const trade of trades) {
      const ts = startOf(trade.ts, timeframe)
      const last = buffer.last()
      if (last && ts < last.ts) continue
      const there = last?.ts === ts ? last : null
      // It was the price before this one all the way until now.
      const price = watchPrices && last ? last.close : trade.price
      const bar = there ?? {
        ts,
        open: price,
        high: price,
        low: price,
        close: price,
        volume: 0,
      }
      const quiet =
        watchPrices && last && !there ? quietBetween(last, bar, span) : []
      const now = grown(bar, trade)
      if (there && same(there, now)) continue
      for (const candle of [...quiet, now]) {
        changed.set(candle.ts, candle)
        buffer.push(candle)
      }
    }
    return [...changed.values()]
  }

  return {
    now: () => (whole ? { whole: true, candles: buffer.snapshot() } : null),
    start(out) {
      const timers = clock()
      let stopAsking: () => void = () => {}

      const load = (limit: number, since: number | null): void => {
        stopAsking()
        held ??= []
        stopAsking = keepAsking(() => history(limit), {
          got: (candles) => {
            const last = candles.at(-1)
            const live = buffer.last()
            const before = since === null || !whole ? [] : buffer.snapshot()
            const told = new Set(candles.map(({ ts }) => ts))
            // It may be a few candles behind, and then ours stand until it is not.
            const all = [
              ...before.filter(
                ({ ts }) => !told.has(ts) && ts < (last?.ts ?? Infinity),
              ),
              ...candles,
            ].sort((a, b) => a.ts - b.ts)
            // Nothing was held any more, so the one that is not over yet went on
            // without this answer.
            if (last && live && !held) {
              if (live.ts === last.ts) {
                const newer = watchPrices ? together : fuller
                all.splice(-1, 1, newer(last, live))
              } else if (live.ts > last.ts) all.push(live)
            }
            buffer.load(all)
            const waited = held ?? []
            held = null
            count(last ? after(last, waited, timeframe) : waited)
            settled = candles.at(-2)?.ts ?? settled
            out.state({ is: 'live' })
            const now = buffer.snapshot()
            if (whole && since !== null) {
              const news = now.filter(({ ts }) => ts >= since)
              if (news.length > 0) out.say({ whole: false, candles: news })
              return
            }
            whole = true
            out.say({ whole: true, candles: now })
          },
          failed: (error) => {
            if (!mayPass(error) && isExchangeError(error)) {
              stop()
              out.state({ is: 'refused', error })
              return
            }
            // Better the candle of this minute than nothing. History goes on
            // being asked for, and says so once it is here.
            const candles = count(held ?? [])
            held = null
            if (candles.length > 0) out.say({ whole: false, candles })
          },
        })
      }

      /** Everything since the last candle that history had when it was over. */
      const missing = (): number => {
        const past = Math.ceil((Date.now() - (settled || Date.now())) / span)
        return Math.min(wanted, Math.max(2, past + 1))
      }

      /** Has history say what the candles that are over by now came to. */
      const settle = (): void => {
        history(missing()).then(
          (candles) => {
            const last = buffer.last()
            if (stopped || held || !last) return
            // The last of its prices is one of right now, which is no candle.
            const over = (watchPrices ? candles.slice(0, -1) : candles).filter(
              ({ ts }) => ts < last.ts,
            )
            const mine = new Map(
              buffer.snapshot().map((candle) => [candle.ts, candle]),
            )
            const news = over.flatMap((candle) => {
              const there = mine.get(candle.ts)
              if (candle.ts <= settled) return []
              const now =
                there && watchPrices ? together(candle, there) : candle
              const told = { ...now, close: candle.close }
              return there && same(there, told) ? [] : told
            })
            settled = over.at(-1)?.ts ?? settled
            if (news.length === 0) return
            for (const candle of news) mine.set(candle.ts, candle)
            const all = [...mine.values()].sort((a, b) => a.ts - b.ts)
            buffer.load(all)
            out.say({
              whole: false,
              candles: all.filter(({ ts }) => ts >= news[0].ts),
            })
          },
          // The next one that ends asks for this one too.
          () => {},
        )
      }

      let stopped = false
      const leave = listen(deps, stream?.topics ?? [], out, {
        asked: () => {
          // What traded until now is in no message, so history has to say it.
          if (whole) load(missing(), buffer.last()?.ts ?? null)
        },
        news: (news) => {
          const trades = tradesIn(news)
          if (!trades) return
          if (held) {
            held.push(...trades)
            return
          }
          const last = buffer.last()
          const candles = count(trades)
          if (candles.length === 0) return
          out.state({ is: 'live' })
          out.say({ whole: false, candles })
          if (last && whole && candles[candles.length - 1].ts > last.ts) {
            timers.after(SETTLE_MS, settle)
          }
        },
      })
      const stop = () => {
        stopped = true
        stopAsking()
        timers.stop()
        leave()
      }
      load(wanted, null)
      return stop
    },
  }
}
