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
  scaleTrades,
  startOf,
} from './watch'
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
    for (const trade of [...trades].sort((a, b) => a.ts - b.ts)) {
      const ts = startOf(trade.ts, timeframe)
      const last = buffer.last()
      if (last && ts < last.ts) continue
      const { price } = trade
      const bar =
        last?.ts === ts
          ? last
          : {
              ts,
              open: price,
              high: price,
              low: price,
              close: price,
              volume: 0,
            }
      changed.set(ts, grown(bar, trade))
      buffer.push(changed.get(ts)!)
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
            const all = [
              ...before.filter(({ ts }) => ts < (candles[0]?.ts ?? Infinity)),
              ...candles,
            ]
            // Nothing was held any more, so the one that is not over yet went on
            // without this answer.
            if (last && live && !held) {
              if (live.ts === last.ts) all.splice(-1, 1, fuller(last, live))
              else if (live.ts > last.ts) all.push(live)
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
            const over = candles.filter(({ ts }) => ts < last.ts)
            const mine = new Map(
              buffer.snapshot().map((candle) => [candle.ts, candle]),
            )
            const news = over.filter((candle) => {
              const there = mine.get(candle.ts)
              return candle.ts > settled && !(there && same(there, candle))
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
      const leave = listen(
        deps,
        deps.file.watchTrades?.(market).topics ?? [],
        out,
        {
          asked: () => {
            // What traded until now is in no message, so history has to say it.
            if (whole) load(missing(), buffer.last()?.ts ?? null)
          },
          news: (news) => {
            if (!('trades' in news)) return
            const trades = scaleTrades(news.trades, market)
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
        },
      )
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
