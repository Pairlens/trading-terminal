// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * The four things there are to watch, each built from what an exchange file
 * says about it: candles, tickers, trades and books.
 *
 * A `Source` runs once however many are watching, and `Shared` hands what it
 * says to all of them. Whoever comes later gets what there is at once.
 */

import { isExchangeError, mayPass } from '../errors'
import { SPAN_MS } from '../format'
import { BookKeeper } from './book'
import { CandleBuffer, sortCandlesAscending } from './candle-buffer'
import type {
  BookNews,
  BookStream,
  ExchangeFile,
  Stream,
  TickerNews,
  Topic,
} from '../format'
import type {
  Book,
  Candle,
  CandleNews,
  Level,
  Market,
  Ticker,
  Timeframe,
  Trade,
} from '../types'
import type { ExchangeError } from '../errors'
import type { Asker } from './asker'
import type { Listener, TopicPool } from './pool'

export type StreamState =
  /** Asked for, and nothing has come yet. */
  | { is: 'starting' }
  | { is: 'live' }
  /**
   * The connection is gone, and the next try is after this long. `since` is
   * when it was last heard, and 0 when it never was.
   */
  | { is: 'waiting'; retryInMs: number; error: unknown; since: number }
  /** The exchange will not send this. It is not asked again. */
  | { is: 'refused'; error: ExchangeError }

export type Out<T> = {
  say: (news: T) => void
  state: (state: StreamState) => void
}

export type Source<T> = {
  start: (out: Out<T>) => () => void
  /** What somebody who comes later is told first. */
  now: () => T | null
}

export type Hear<T> = (news: T) => void
export type HearState = (state: StreamState) => void

export type Deps = {
  file: ExchangeFile
  ask: Asker
  pool: (topic: Topic) => TopicPool
  refused: (said: string) => ExchangeError
}

export const HISTORY = 300
/** The most candles kept, and so the most a newcomer is given. */
export const KEPT_CANDLES = 1000
/** Enough to know a trade again that an exchange sends twice after a reconnect. */
const KEPT_TRADE_IDS = 500
const KEPT_TRADES = 100
const RETRY_MS = [2_500, 5_000, 10_000, 20_000, 40_000, 60_000]
/** A book that keeps losing its place is not asked for faster than this. */
const BOOK_RETRY_MS = [0, 1_000, 2_000, 5_000, 15_000, 30_000]
/** How long a book has to hold before a hole in it counts as the first again. */
const BOOK_STEADY_MS = 60_000

export class Shared<T> {
  private readonly hears = new Map<number, [Hear<T>, HearState | undefined]>()
  private next = 0
  private stop: (() => void) | null = null
  private last: StreamState = { is: 'starting' }

  constructor(
    private readonly source: Source<T>,
    private readonly onEmpty: () => void,
  ) {}

  add(hear: Hear<T>, onState?: HearState): () => void {
    const id = this.next++
    const isFirst = this.hears.size === 0
    this.hears.set(id, [hear, onState])
    onState?.(this.last)
    if (isFirst) {
      const stop = this.source.start({
        say: (news) => {
          for (const [each] of [...this.hears.values()]) each(news)
        },
        state: (state) => {
          if (state.is === 'live' && this.last.is === 'live') return
          this.last = state
          for (const [, each] of [...this.hears.values()]) each?.(state)
        },
      })
      this.stop = stop
    } else {
      const now = this.source.now()
      if (now !== null) hear(now)
    }
    return () => {
      if (!this.hears.delete(id) || this.hears.size > 0) return
      this.end()
      this.onEmpty()
    }
  }

  end(): void {
    this.hears.clear()
    this.stop?.()
    this.stop = null
  }
}

/** Timers of one source, all gone when it stops. */
export function clock() {
  const timers = new Set<ReturnType<typeof setTimeout>>()
  return {
    after(ms: number, run: () => void): void {
      const timer = setTimeout(() => {
        timers.delete(timer)
        run()
      }, ms)
      timers.add(timer)
    },
    stop(): void {
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
    },
  }
}

const stepOf = (steps: Array<number>, attempt: number): number =>
  steps[Math.min(attempt, steps.length - 1)]

/**
 * Asks until there is an answer, slower each time. Gives up only on an answer
 * that would be the same tomorrow.
 */
export function keepAsking<T>(
  ask: () => Promise<T>,
  then: {
    got: (answer: T) => void
    /** `retryInMs` means nothing for an error that will not pass. */
    failed: (error: unknown, retryInMs: number) => void
  },
): () => void {
  const timers = clock()
  let stopped = false
  const attempt = (n: number): void => {
    ask().then(
      (answer) => {
        if (!stopped) then.got(answer)
      },
      (error: unknown) => {
        if (stopped) return
        const asked = isExchangeError(error) ? (error.retryAfterMs ?? 0) : 0
        const wait = Math.max(asked, stepOf(RETRY_MS, n))
        then.failed(error, wait)
        if (!stopped && mayPass(error)) {
          timers.after(wait, () => attempt(n + 1))
        }
      },
    )
  }
  attempt(0)
  return () => {
    stopped = true
    timers.stop()
  }
}

/** Joins every topic of a stream, and tells its state. */
export function listen(
  deps: Deps,
  topics: Array<Topic>,
  out: Out<never>,
  on: {
    news: Listener['hear']
    /** Everything has been asked for anew on a fresh connection. */
    asked?: () => void
  },
): () => void {
  let stopped = false
  const leave: Array<() => void> = []
  const stop = () => {
    stopped = true
    for (const each of leave) each()
    leave.length = 0
  }
  for (const topic of topics) {
    if (stopped) break
    leave.push(
      deps.pool(topic).listen(topic, {
        hear: (news) => {
          if (stopped) return
          if ('refused' in news) {
            stop()
            out.state({ is: 'refused', error: deps.refused(news.refused) })
            return
          }
          on.news(news)
        },
        line: (state) => {
          if (stopped) return
          if (state.is === 'asked') on.asked?.()
          else out.state(state)
        },
      }),
    )
  }
  return stop
}

/** Contracts in coins, without the dust that floating point leaves behind. */
export const times = (contracts: number, size: number): number =>
  Number((contracts * size).toPrecision(14))

// Candles

/** Two views of one candle: a candle only ever grows, so the fuller is newer. */
export function fuller(a: Candle, b: Candle): Candle {
  return b.volume >= a.volume ? b : a
}

function joined(a: Array<Candle>, b: Array<Candle>): Array<Candle> {
  const byTime = new Map<number, Candle>()
  for (const candle of a) byTime.set(candle.ts, candle)
  for (const candle of b) {
    const there = byTime.get(candle.ts)
    byTime.set(candle.ts, there ? fuller(there, candle) : candle)
  }
  return sortCandlesAscending([...byTime.values()])
}

export function scaleCandles(
  candles: Array<Candle>,
  market: Market,
): Array<Candle> {
  if (market.contractSize === 1) return candles
  return candles.map((candle) => ({
    ...candle,
    volume: times(candle.volume, market.contractSize),
  }))
}

/** Weeks begin on a Monday, and the first day of 1970 was a Thursday. */
const FIRST_MONDAY = 4 * SPAN_MS['1d']

/**
 * When the candle began that this moment is in. `daysBegin` is for an exchange
 * whose days do not begin at midnight UTC.
 */
export function startOf(
  ts: number,
  timeframe: Timeframe,
  daysBegin = 0,
): number {
  const span = SPAN_MS[timeframe]
  // A day that begins in the evening is the next one already.
  const day = daysBegin > 0 ? daysBegin - SPAN_MS['1d'] : 0
  if (timeframe === '1M') {
    const date = new Date(ts - day)
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) + day
  }
  const first = timeframe === '1w' ? FIRST_MONDAY + day : day
  return Math.floor((ts - first) / span) * span + first
}

/**
 * Longer candles made of short ones, oldest first. The first is left out when
 * the short ones begin in the middle of it, unless it is all there is.
 */
export function foldCandles(
  parts: Array<Candle>,
  timeframe: Timeframe,
  daysBegin?: number,
): Array<Candle> {
  const folded: Array<Candle> = []
  for (const part of parts) {
    const ts = startOf(part.ts, timeframe, daysBegin)
    const last = folded.at(-1)
    if (last?.ts !== ts) {
      folded.push({ ...part, ts })
      continue
    }
    last.high = Math.max(last.high, part.high)
    last.low = Math.min(last.low, part.low)
    last.close = part.close
    last.volume = Number((last.volume + part.volume).toPrecision(14))
  }
  const isCut = folded.length > 1 && folded[0].ts !== parts[0].ts
  return isCut ? folded.slice(1) : folded
}

/** The candles of a quiet time, for an exchange that writes them down too. */
export function quietBetween(
  last: Candle,
  next: Candle,
  span: number,
): Array<Candle> {
  const candles: Array<Candle> = []
  const { close } = last
  for (
    let ts = last.ts + span;
    ts < next.ts && candles.length < KEPT_CANDLES;
    ts += span
  ) {
    candles.push({
      ts,
      open: close,
      high: close,
      low: close,
      close,
      volume: 0,
    })
  }
  return candles
}

export function candleSource(
  deps: Deps,
  market: Market,
  timeframe: Timeframe,
  history: (limit: number) => Promise<Array<Candle>>,
  wanted = HISTORY,
): Source<CandleNews> {
  const buffer = new CandleBuffer(KEPT_CANDLES)
  const span = SPAN_MS[timeframe]
  const { writesQuiet } = deps.file
  const isFilledIn =
    typeof writesQuiet === 'function' ? writesQuiet(market) : writesQuiet
  /** History is in, so what is here is whole. */
  let whole = false
  /** What the stream said while history was on its way. */
  let held: Array<Candle> | null = []
  /** The stream was asked for anew, so there may be a hole before its next word. */
  let fresh = false

  return {
    now: () => (whole ? { whole: true, candles: buffer.snapshot() } : null),
    start(out) {
      let stopAsking: () => void = () => {}

      /** Lets go of what was held, after history came or failed to. */
      const release = (): Array<Candle> => {
        const candles = held ?? []
        held = null
        return candles
      }

      const load = (limit: number, since: number | null): void => {
        stopAsking()
        stopAsking = keepAsking(() => history(limit), {
          got: (candles) => {
            const reaches =
              since !== null && candles.length > 0 && candles[0].ts <= since
            // A failed attempt let through what was held already.
            const live = held === null ? buffer.snapshot() : release()
            const lastBefore = candles.at(-1)?.ts ?? 0
            if (live.length > 0 && live[0].ts <= lastBefore + span) {
              fresh = false
            }
            const all = joined(
              joined(reaches ? buffer.snapshot() : [], candles),
              live,
            )
            buffer.load(all)
            out.state({ is: 'live' })
            if (reaches && whole) {
              const news = all.filter((candle) => candle.ts >= since)
              out.say({ whole: false, candles: news })
              return
            }
            whole = true
            out.say({ whole: true, candles: buffer.snapshot() })
          },
          failed: (error) => {
            if (!mayPass(error) && isExchangeError(error)) {
              stop()
              out.state({ is: 'refused', error })
              return
            }
            // Better the candle of this minute than nothing. History goes on
            // being asked for, and says so once it is here.
            const candles = release()
            for (const candle of candles) buffer.push(candle)
            if (candles.length > 0) out.say({ whole: false, candles })
          },
        })
      }

      const leave = listen(
        deps,
        deps.file.watchCandles?.(market, timeframe).topics ?? [],
        out,
        {
          asked: () => {
            fresh = true
          },
          news: (news) => {
            if (!('candles' in news) || news.candles.length === 0) return
            const candles = sortCandlesAscending(
              scaleCandles(news.candles, market),
            )
            if (held) {
              held = joined(held, candles)
              return
            }
            const last = buffer.last()
            if (fresh && whole && last && candles[0].ts > last.ts) {
              // Bars may have come and gone while nobody was listening.
              held = candles
              fresh = false
              const missed = Math.ceil((Date.now() - last.ts) / span) + 2
              load(Math.min(wanted, Math.max(2, missed)), last.ts)
              return
            }
            fresh = false
            const all =
              isFilledIn && last
                ? [...quietBetween(last, candles[0], span), ...candles]
                : candles
            for (const candle of all) buffer.push(candle)
            out.state({ is: 'live' })
            out.say({ whole: false, candles: all })
          },
        },
      )
      const stop = () => {
        stopAsking()
        leave()
      }
      load(wanted, null)
      return stop
    },
  }
}

/** Candles an exchange does not have, made of shorter ones that it does. */
export function foldedSource(
  {
    timeframe,
    source,
    daysBegin,
  }: Record<'timeframe' | 'source', Timeframe> & { daysBegin?: number },
  of: (wanted: number) => Source<CandleNews>,
): Source<CandleNews> {
  const parts = of((HISTORY * SPAN_MS[timeframe]) / SPAN_MS[source])
  /** Those from this moment on. */
  const since = (ts: number): Array<Candle> => {
    const from = startOf(ts, timeframe, daysBegin)
    const all = parts.now()?.candles ?? []
    return foldCandles(
      all.filter((part) => part.ts >= from),
      timeframe,
      daysBegin,
    )
  }
  return {
    now: () => (parts.now() ? { whole: true, candles: since(0) } : null),
    start: (out) =>
      parts.start({
        state: out.state,
        say: ({ whole, candles }) => {
          // Without the ones before it a part would look like the whole.
          if (candles.length === 0 || !parts.now()) return
          out.say({ whole, candles: since(whole ? 0 : candles[0].ts) })
        },
      }),
  }
}

// Tickers

const NO_TICKER: Omit<Ticker, 'last' | 'ts'> = {
  bid: null,
  ask: null,
  high24h: null,
  low24h: null,
  volume24h: null,
  worth24h: null,
  change24h: null,
  mark: null,
  index: null,
  funding: null,
  openInterest: null,
}

/** A whole ticker from what an exchange said, or null while there is no price. */
export function fullTicker(
  { dayInCoins }: Pick<ExchangeFile, 'dayInCoins'>,
  said: TickerNews,
  market: Market | null,
): Ticker | null {
  const { last, dayAgo, ...rest } = said
  if (last === undefined || !(last > 0)) return null
  const units = market?.contractSize ?? 1
  const whole: Ticker = { ...NO_TICKER, ts: Date.now(), ...rest, last }
  if (dayAgo !== undefined && dayAgo > 0) {
    whole.change24h = ((last - dayAgo) / dayAgo) * 100
  }
  if (units !== 1) {
    if (whole.volume24h !== null && !dayInCoins) {
      whole.volume24h = times(whole.volume24h, units)
    }
    if (whole.openInterest !== null) {
      whole.openInterest = times(whole.openInterest, units)
    }
  }
  return whole
}

export function tickerSource(deps: Deps, market: Market): Source<Ticker> {
  let said: TickerNews = {}
  return {
    now: () => fullTicker(deps.file, said, market),
    start(out) {
      const stream = deps.file.watchTicker?.(market) ?? { topics: [] }
      let live = false
      const tell = (now: TickerNews): void => {
        said = now
        const ticker = fullTicker(deps.file, said, market)
        if (ticker) out.say(ticker)
      }
      const unseed = seed(deps, stream, (news) => {
        // What the stream has said already is newer, and may be only a part.
        if (!live) tell({ ...said, ...news })
        else if (Object.keys(news).some((what) => !(what in said))) {
          tell({ ...news, ...said })
        }
      })
      const leave = listen(deps, stream.topics, out, {
        news: (news) => {
          if (!('ticker' in news)) return
          live = true
          out.state({ is: 'live' })
          tell({ ...said, ts: Date.now(), ...news.ticker })
        },
      })
      return () => {
        unseed()
        leave()
      }
    },
  }
}

/** Prices come within a moment, and some markets have none to tell. */
const NO_MORE_MS = 500
const PRICES_MS = 10_000

/** Listens until every market has said its price, or no more of them do. */
export function hearPrices(
  deps: Deps,
  markets: Array<Market>,
): Promise<Map<string, Ticker>> {
  return new Promise((resolve, reject) => {
    const found = new Map<string, Ticker>()
    const waiting = new Set(markets.map(({ id }) => id))
    const leave: Array<() => void> = []
    let quiet: ReturnType<typeof setTimeout> | null = null
    const over = (then: () => void): void => {
      clearTimeout(late)
      if (quiet) clearTimeout(quiet)
      for (const each of leave) each()
      leave.length = 0
      then()
    }
    const enough = () => over(() => resolve(found))
    const late = setTimeout(enough, PRICES_MS)
    const done = (id: string): void => {
      if (!waiting.delete(id)) return
      if (waiting.size === 0) {
        enough()
        return
      }
      if (quiet) clearTimeout(quiet)
      quiet = setTimeout(enough, NO_MORE_MS)
    }
    for (const market of markets) {
      let said: TickerNews = {}
      const hear: Listener['hear'] = (news) => {
        if ('refused' in news) done(market.id)
        if (!('ticker' in news)) return
        said = { ...said, ...news.ticker }
        const ticker = fullTicker(deps.file, said, market)
        if (ticker) found.set(market.id, ticker)
        done(market.id)
      }
      const line: Listener['line'] = (state) => {
        if (state.is === 'waiting') over(() => reject(state.error))
      }
      for (const topic of deps.file.watchTicker?.(market).topics ?? []) {
        leave.push(
          deps.pool(topic).listen({ ...topic, anew: true }, { hear, line }),
        )
      }
    }
    if (markets.length === 0) enough()
  })
}

/** Shows something by request while the stream has nothing to say yet. */
function seed<T>(
  deps: Deps,
  stream: Stream<T>,
  show: (answer: T) => void,
): () => void {
  let stopped = false
  if (stream.first) {
    deps.ask(stream.first).then(
      (answer) => {
        if (!stopped) show(answer)
      },
      // Only a head start. The stream is what counts.
      () => {},
    )
  }
  return () => {
    stopped = true
  }
}

// Trades

/**
 * Oldest first and in coins. One order may trade with several in the same
 * moment, so a list that came newest first is turned round before it is sorted.
 */
export function readTrades(
  trades: Array<Trade>,
  { contractSize }: Market,
): Array<Trade> {
  const isTurned =
    trades.length > 1 && trades[0].ts > trades[trades.length - 1].ts
  return (isTurned ? [...trades].reverse() : trades)
    .map((trade) =>
      contractSize === 1
        ? trade
        : { ...trade, size: times(trade.size, contractSize) },
    )
    .sort((a, b) => a.ts - b.ts)
}

/** The last trades, and which of those that come in are new. */
export function keepTrades(market: Market) {
  const known = new Set<string>()
  let recent: Array<Trade> = []
  return {
    now: () => (recent.length > 0 ? recent : null),
    add(news: Array<Trade>): Array<Trade> {
      const trades = readTrades(
        news.filter((trade) => !known.has(trade.id)),
        market,
      )
      for (const { id } of trades) known.add(id)
      while (known.size > KEPT_TRADE_IDS) {
        known.delete(known.values().next().value as string)
      }
      recent = [...recent, ...trades].slice(-KEPT_TRADES)
      return trades
    },
  }
}

export function tradeSource(
  deps: Deps,
  market: Market,
  stream: Stream<Array<Trade>>,
): Source<Array<Trade>> {
  const kept = keepTrades(market)
  return {
    now: kept.now,
    start(out) {
      const add = (news: Array<Trade>): void => {
        const trades = kept.add(news)
        if (trades.length > 0) out.say(trades)
      }
      let live = false
      const unseed = seed(deps, stream, (trades) => {
        if (!live) add(trades)
      })
      const leave = listen(deps, stream.topics, out, {
        news: (news) => {
          if (!('trades' in news)) return
          live = true
          out.state({ is: 'live' })
          add(news.trades)
        },
      })
      return () => {
        unseed()
        leave()
      }
    },
  }
}

// Books

const scaleLevels = (levels: Array<Level>, units: number): Array<Level> =>
  units === 1
    ? levels
    : levels.map(([price, size]): Level => [price, times(size, units)])

/** A whole book by request. */
export function fullBook(news: BookNews, market: Market, levels: number): Book {
  const keeper = new BookKeeper()
  keeper.take({ ...news, whole: true })
  return inCoins(keeper.top(levels), market)
}

const inCoins = (book: Book, market: Market): Book => ({
  bids: scaleLevels(book.bids, market.contractSize),
  asks: scaleLevels(book.asks, market.contractSize),
  ts: book.ts,
})

export function bookSource(
  deps: Deps,
  market: Market,
  levels: number,
): Source<Book> {
  const stream: BookStream = deps.file.watchBook?.(market) ?? { topics: [] }
  const keeper = new BookKeeper(stream)
  /** The last one told, which stays on screen while a hole is mended. */
  let shown: Book | null = null

  return {
    now: () => shown,
    start(out) {
      const timers = clock()
      let stopAsking: () => void = () => {}
      let asking = false
      let mending = false
      let holes = 0
      let lastHole = 0
      /** Changes that came before the whole book did. */
      let early: Array<BookNews> = []

      const show = (): void => {
        shown = inCoins(keeper.top(levels), market)
        out.state({ is: 'live' })
        out.say(shown)
      }

      const askForWhole = (): void => {
        if (!stream.whole || asking) return
        const { whole } = stream
        asking = true
        stopAsking = keepAsking(() => deps.ask(whole), {
          got: (news) => {
            asking = false
            const waited = early
            early = []
            keeper.take({ ...news, whole: true })
            for (const each of waited) {
              if (keeper.take(each) === 'gap') {
                mend()
                return
              }
            }
            show()
          },
          failed: (error) => {
            if (mayPass(error) || !isExchangeError(error)) return
            stop()
            out.state({ is: 'refused', error })
          },
        })
      }

      /** Throws the book away and asks for it again, slower each time. */
      const mend = (): void => {
        if (mending) return
        mending = true
        keeper.reset()
        early = []
        const now = Date.now()
        if (now - lastHole > BOOK_STEADY_MS) holes = 0
        lastHole = now
        timers.after(stepOf(BOOK_RETRY_MS, holes++), () => {
          mending = false
          if (stream.whole) askForWhole()
          else for (const topic of stream.topics) deps.pool(topic).again(topic)
        })
      }

      const leave = listen(deps, stream.topics, out, {
        asked: () => {
          keeper.reset()
          early = []
          stopAsking()
          asking = false
        },
        news: (news) => {
          if (!('book' in news) || mending) return
          const taken = keeper.take(news.book)
          if (taken === 'gap') mend()
          else if (taken === 'in') show()
          else if (stream.whole) {
            early.push(news.book)
            askForWhole()
          }
        },
      })
      const unseed = seed(deps, stream, (news) => {
        if (keeper.ready || shown) return
        shown = fullBook(news, market, levels)
        out.say(shown)
      })
      const stop = () => {
        timers.stop()
        stopAsking()
        unseed()
        leave()
      }
      return stop
    },
  }
}
