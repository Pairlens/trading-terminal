// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * The four things there are to watch, at an exchange that streams none of them
 * to us. It is asked again and again, for as long as somebody is watching, and
 * what comes out looks the same as from a stream.
 */

import { isExchangeError, mayPass } from '../errors'
import { SPAN_MS } from '../format'
import { CandleBuffer } from './candle-buffer'
import {
  HISTORY,
  KEPT_CANDLES,
  clock,
  fullBook,
  fullTicker,
  keepTrades,
} from './watch'
import type { ExchangeFile } from '../format'
import type {
  Book,
  Candle,
  CandleNews,
  Market,
  Ticker,
  Timeframe,
  Trade,
} from '../types'
import type { Deps, Out, Source } from './watch'

/** The longest pause between two tries at an exchange that does not answer. */
const MOST_MS = 60_000

const everyMs = (deps: Deps, what: keyof Pace): number =>
  deps.file.asksEveryMs?.[what] ?? MOST_MS

type Pace = NonNullable<ExchangeFile['asksEveryMs']>

/** An outcome that has paid trades no more, so once is enough. */
const isOver = ({ outcome }: Market): boolean =>
  outcome !== undefined && outcome.paid !== null

/**
 * Asks, and asks again after `pause`. When nobody answers that gets longer each
 * time, and one miss alone is no news to whoever has something on screen. An
 * exchange that is busy did answer, and said for how long.
 */
function askOver<T>(
  { pause, once }: { pause: number; once: boolean },
  ask: () => Promise<T>,
  got: (answer: T) => void,
  out: Out<never>,
): () => void {
  const timers = clock()
  let stopped = false
  let misses = 0
  let since = 0
  const attempt = (): void => {
    ask().then(
      (answer) => {
        if (stopped) return
        misses = 0
        since = Date.now()
        got(answer)
        out.state({ is: 'live' })
        if (!once) timers.after(pause, attempt)
      },
      (error: unknown) => {
        if (stopped) return
        if (isExchangeError(error) && !mayPass(error)) {
          out.state({ is: 'refused', error })
          return
        }
        const busy = isExchangeError(error) && error.kind === 'busy'
        const longer = busy ? pause : pause * 2 ** misses
        misses += 1
        const retryInMs = Math.max(
          (isExchangeError(error) && error.retryAfterMs) || 0,
          Math.min(longer, MOST_MS),
        )
        if (misses > 1 || since === 0) {
          out.state({ is: 'waiting', retryInMs, error, since })
        }
        timers.after(retryInMs, attempt)
      },
    )
  }
  attempt()
  return () => {
    stopped = true
    timers.stop()
  }
}

const same = (a: Candle | undefined, b: Candle): boolean =>
  a !== undefined &&
  a.open === b.open &&
  a.high === b.high &&
  a.low === b.low &&
  a.close === b.close &&
  a.volume === b.volume

export function askedCandles(
  deps: Deps,
  market: Market,
  timeframe: Timeframe,
  history: (limit: number) => Promise<Array<Candle>>,
  wanted = HISTORY,
): Source<CandleNews> {
  const buffer = new CandleBuffer(Math.max(KEPT_CANDLES, wanted))
  const span = SPAN_MS[timeframe]
  /** History is in, so what is here is whole. */
  let whole = false

  /** The one that is not over yet, the one before it, and all that were missed. */
  const missing = (): number => {
    const last = buffer.last()
    if (!whole || !last) return wanted
    const past = Math.ceil((Date.now() - last.ts) / span)
    return Math.min(wanted, Math.max(2, past + 1))
  }

  return {
    now: () => (whole ? { whole: true, candles: buffer.snapshot() } : null),
    start: (out) =>
      askOver(
        { pause: everyMs(deps, 'candles'), once: isOver(market) },
        () => history(missing()),
        (candles) => {
          if (!whole) {
            whole = true
            buffer.load(candles)
            out.say({ whole: true, candles: buffer.snapshot() })
            return
          }
          const there = new Map(buffer.snapshot().map((bar) => [bar.ts, bar]))
          const last = buffer.last()?.ts ?? 0
          // What was left out of the history as a quiet minute stays out.
          const news = candles.filter(
            (bar) =>
              (bar.ts > last || there.has(bar.ts)) &&
              !same(there.get(bar.ts), bar),
          )
          if (news.length === 0) return
          for (const bar of news) there.set(bar.ts, bar)
          buffer.load([...there.values()].sort((a, b) => a.ts - b.ts))
          out.say({ whole: false, candles: news })
        },
        out,
      ),
  }
}

export function askedTicker(deps: Deps, market: Market): Source<Ticker> {
  let last: Ticker | null = null
  return {
    now: () => last,
    start(out) {
      const question = deps.file.ticker?.(market)
      if (!question) return () => {}
      return askOver(
        { pause: everyMs(deps, 'ticker'), once: isOver(market) },
        () => deps.ask(question),
        (said) => {
          last = fullTicker(deps.file, said, market)
          if (last) out.say(last)
        },
        out,
      )
    },
  }
}

export function askedTrades(deps: Deps, market: Market): Source<Array<Trade>> {
  const kept = keepTrades(market)
  return {
    now: kept.now,
    start(out) {
      const question = deps.file.trades?.(market)
      if (!question) return () => {}
      return askOver(
        { pause: everyMs(deps, 'trades'), once: isOver(market) },
        () => deps.ask(question),
        (all) => {
          const news = kept.add(all)
          if (news.length > 0) out.say(news)
        },
        out,
      )
    },
  }
}

export function askedBook(
  deps: Deps,
  market: Market,
  levels: number,
): Source<Book> {
  let shown: Book | null = null
  return {
    now: () => shown,
    start: (out) =>
      askOver(
        { pause: everyMs(deps, 'book'), once: isOver(market) },
        () => deps.ask(deps.file.book(market)),
        (news) => {
          shown = fullBook(news, market, levels)
          out.say(shown)
        },
        out,
      ),
  }
}
