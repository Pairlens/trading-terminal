// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Live connector conformance harness.
 *
 * Unlike the offline golden tests (which feed hand-written wire fixtures
 * through the parsers), this harness drives each connector's REAL WebSocket +
 * REST clients against the REAL exchange and asserts the normalized output
 * obeys the canonical contract (`@pairlens/market-engine/validation`). It is
 * the instrument that catches exchange contract drift and connector-specific
 * streaming bugs — e.g. a connector that backfills history but never streams a
 * forming-bar update (the "chart doesn't move" class of bug).
 *
 * Network-bound and time-bound, so it is OPT-IN: the test wrapper skips unless
 * `PAIRLENS_LIVE_CONNECTORS=1`. Run via `bun run test:connectors:live`.
 */

import {
  validateCandle,
  validateOrderbookSide,
  validateTicker,
} from '@pairlens/market-engine/validation'
import { isProviderThrottledError } from '@pairlens/market-engine/errors'
import { timeframeToMs } from '@pairlens/shared'
import { onceFree, waitFor } from '../../test-utils/async'
import type {
  Candle,
  CandleUpdate,
  OrderbookUpdate,
  TickerUpdate,
} from '@pairlens/market-engine/types'
import type { Timeframe } from '@pairlens/shared/types'

// ── Driver contract ──────────────────────────────────────────────────
// Connectors expose a WsClient class + standalone REST fns rather than a
// uniform MarketAdapter, so each connector supplies a small driver that
// adapts those into this shape. See drivers.ts.

export type WsClientLike = {
  subscribeCandles: (
    pair: string,
    timeframe: string,
    country: string,
    cb: (u: CandleUpdate) => void,
  ) => () => void
  subscribeTicker: (
    pair: string,
    country: string,
    cb: (u: TickerUpdate) => void,
  ) => () => void
  subscribeOrderbook: (
    pair: string,
    country: string,
    cb: (u: OrderbookUpdate) => void,
  ) => () => void
  /**
   * Awaited by every caller. A destroy that is fired and forgotten leaves the
   * venue's sockets and ccxt's timers running into the NEXT connector's test,
   * where whatever they throw is charged to a venue that did nothing.
   */
  destroy: () => Promise<void>
}

export type LiveDriver = {
  name: string
  /** Exchange-appropriate spot pair (BTC-USDT or nearest equivalent). */
  pair: string
  timeframe: string
  country: string
  pluginId: string
  /** What the terminal calls this exchange, in a chart's address for one. */
  market: string
  /** Finds what to look at when nothing can be written down. See `ready`. */
  pickQuestion?: () => Promise<{ pair: string; eventId: string }>
  /** The event the pair is an outcome of. Its page is the event's. */
  eventId?: string
  /** Refuses an American address, whoever asks. */
  refusesUs?: boolean
  /**
   * It counts what an address asks, and a cloud machine shares its address with
   * strangers. Being told to wait all the time says nothing about us there.
   */
  sharesItsTurns?: boolean
  /** Bars a hundred asked for must bring back. */
  minHistory?: number
  makeClient: () => WsClientLike
  fetchHistory: (
    pair: string,
    timeframe: string,
    limit: number,
    country: string,
  ) => Promise<Array<Candle>>
}

/** The driver with a pair that exists today. */
export async function ready(driver: LiveDriver): Promise<LiveDriver> {
  if (!driver.pickQuestion) return driver
  return { ...driver, ...(await driver.pickQuestion()) }
}

export type CheckResult = {
  ok: boolean
  info: string
  /**
   * The venue gave the check nothing to look at: no trade landed in the
   * window, so no bar could form. Not a failure, because the connector did
   * nothing wrong, and not a PASS either, because nothing was proven. The
   * matrix prints it as IDLE so the two can never be confused.
   */
  idle?: boolean
}

export type ConnectorResults = {
  name: string
  restHistory: CheckResult
  tickerStream: CheckResult
  orderbookStream: CheckResult
  candleSnapshot: CheckResult
  candleFormingUpdate: CheckResult
}

// ── Tunables ─────────────────────────────────────────────────────────
const HISTORY_MIN = 20
const TICKER_TIMEOUT = 20_000
const BOOK_TIMEOUT = 20_000
// Forming-bar detection needs a couple of same-bucket ticks. BTC on 1m is
// liquid enough that this lands within seconds; the ceiling guards a stall.
const CANDLE_TIMEOUT = 40_000
const BEHIND_MS = 30_000
// How far the runner's clock may disagree with the venue's before a bar is
// misread. A bar only counts as forming while it has more than this left to
// run, so a close-only connector delivering the bar that just ended cannot
// pass on a runner whose clock is a little slow.
const CLOCK_SKEW_MS = 2_000
// Bars asked of the venue when the stream proved nothing, to tell a market
// that did not trade from a stream that did not deliver.
const IDLE_PROBE_BARS = 5
// How far a venue's own two readings of one bar's volume may sit apart.
const VOLUME_ROUNDING = 0.001

const pass = (info: string): CheckResult => ({ ok: true, info })
const failed = (info: string): CheckResult => ({ ok: false, info })
const idle = (info: string): CheckResult => ({ ok: true, idle: true, info })

/** Somebody else took all the turns there were. */
const NO_TURN = idle('the venue had no time for this address, so nobody knows')

const hadNoTurn = (d: LiveDriver, e: unknown): boolean =>
  d.sharesItsTurns === true && isProviderThrottledError(e) && e.status === 429

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message
  return String(e)
}

/**
 * Subscribe, accumulate updates, and resolve as soon as `predicate` is true
 * (or on timeout). Always tears the subscription down before resolving so a
 * connector's WS doesn't leak across checks.
 */
function collect<TUpdate>(
  subscribe: (cb: (u: TUpdate) => void) => () => void,
  predicate: (u: TUpdate, all: Array<TUpdate>) => boolean,
  timeoutMs: number,
): Promise<{ matched: TUpdate | null; all: Array<TUpdate> }> {
  return new Promise((resolve) => {
    const all: Array<TUpdate> = []
    let done = false
    let unsub: () => void = () => {}

    const finish = (matched: TUpdate | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      try {
        unsub()
      } catch {
        // ignore teardown errors
      }
      resolve({ matched, all })
    }

    const timer = setTimeout(() => finish(null), timeoutMs)

    try {
      unsub = subscribe((u) => {
        all.push(u)
        if (predicate(u, all)) finish(u)
      })
    } catch (e) {
      finish(null)
      void e
    }
  })
}

/** Subscribes, and says how to stop. One that cannot start hears nothing. */
function listen<TUpdate>(
  subscribe: (cb: (u: TUpdate) => void) => () => void,
  hear: (u: TUpdate) => void,
): () => void {
  let stop = () => {}
  try {
    stop = subscribe(hear)
  } catch {
    // What nobody hears is judged like silence.
  }
  return () => {
    try {
      stop()
    } catch {
      // ignore teardown errors
    }
  }
}

async function checkRestHistory(d: LiveDriver): Promise<CheckResult> {
  try {
    const candles = await onceFree(() =>
      d.fetchHistory(d.pair, d.timeframe, 100, d.country),
    )
    const enough = d.minHistory ?? HISTORY_MIN
    if (!candles || candles.length < enough) {
      return failed(`only ${candles?.length ?? 0} candles (need ≥${enough})`)
    }
    for (const c of candles) {
      const v = validateCandle(c)
      if (!v.ok) return failed(`invalid candle: ${v.errors[0]}`)
    }
    for (let i = 1; i < candles.length; i++) {
      if (candles[i].ts <= candles[i - 1].ts) {
        return failed(`non-ascending ts at index ${i}`)
      }
    }
    return pass(`${candles.length} candles`)
  } catch (e) {
    return hadNoTurn(d, e) ? NO_TURN : failed(errMsg(e))
  }
}

async function checkTicker(
  client: WsClientLike,
  d: LiveDriver,
): Promise<CheckResult> {
  const { matched } = await collect<TickerUpdate>(
    (cb) => client.subscribeTicker(d.pair, d.country, cb),
    (u) => u?.type === 'ticker' && u.ticker?.last > 0,
    TICKER_TIMEOUT,
  )
  if (!matched) return failed('no ticker within timeout')
  const v = validateTicker(matched.ticker)
  if (!v.ok) return failed(`invalid ticker: ${v.errors[0]}`)
  return pass(`last=${matched.ticker.last}`)
}

async function checkOrderbook(
  client: WsClientLike,
  d: LiveDriver,
): Promise<CheckResult> {
  const { matched } = await collect<OrderbookUpdate>(
    (cb) => client.subscribeOrderbook(d.pair, d.country, cb),
    (u) => (u?.bids?.length ?? 0) > 0 && (u?.asks?.length ?? 0) > 0,
    BOOK_TIMEOUT,
  )
  if (!matched) return failed('no orderbook within timeout')
  const vb = validateOrderbookSide(matched.bids, 'bids')
  if (!vb.ok) return failed(`bids: ${vb.errors[0]}`)
  const va = validateOrderbookSide(matched.asks, 'asks')
  if (!va.ok) return failed(`asks: ${va.errors[0]}`)
  const bestBid = matched.bids[0][0]
  const bestAsk = matched.asks[0][0]
  if (bestBid >= bestAsk) {
    return failed(`crossed book: bid ${bestBid} ≥ ask ${bestAsk}`)
  }
  return pass(`bid=${bestBid} ask=${bestAsk}`)
}

export type CandleCheckOptions = {
  /** How long to wait for the snapshot and a forming bar. */
  timeoutMs?: number
  /** How long a stream may be behind what the venue says when it is asked. */
  behindMs?: number
  /** How long to go on asking a venue that has no time for us. */
  patienceMs?: number
  /** The clock bars are judged open or closed against. */
  now?: () => number
}

/**
 * True while `candle` is the bar the clock is in.
 *
 * Bucket width comes from the timeframe, and the skew allowance only ever
 * narrows the window, so a bar that has just closed reads as closed even on a
 * runner a little behind the venue.
 */
export function isOpenBar(
  candle: Candle,
  widthMs: number,
  nowMs: number,
): boolean {
  return (
    candle.ts - CLOCK_SKEW_MS <= nowMs &&
    nowMs < candle.ts + widthMs - CLOCK_SKEW_MS
  )
}

const barTime = (ts: number): string =>
  `${new Date(ts).toISOString().slice(0, 16)}Z`

/**
 * Verify the candle stream both backfills a snapshot AND streams a live
 * forming-bar update: the bar the clock is in, delivered and then delivered
 * again as it moves. A connector that only emits on candle close (or with a
 * mis-aligned/seconds ts) fails the forming check, which is exactly the
 * "indicators move but the price chart is frozen" symptom.
 *
 * It waits for BOTH. The two race: the snapshot is a REST read and the
 * updates are a socket, and on Kraken and Bitfinex the socket regularly
 * wins. A check that stopped at the first forming bar reported "no snapshot"
 * for a snapshot that was half a second away, which is most of the red this
 * job has ever shown for those two.
 */
export async function checkCandles(
  client: WsClientLike,
  d: LiveDriver,
  opts: CandleCheckOptions = {},
): Promise<{ snapshot: CheckResult; forming: CheckResult }> {
  const timeoutMs = opts.timeoutMs ?? CANDLE_TIMEOUT
  const clock = opts.now ?? Date.now
  const widthMs = timeframeToMs(d.timeframe as Timeframe)
  let snapshotCandle: Candle | null = null
  let formingCandle: Candle | null = null
  let futureCandle: { candle: Candle; at: number } | null = null
  let updates = 0
  // The newest bar the stream delivered by either route. When nothing forms,
  // this is what the venue's own REST bars are held against.
  let newestStreamed: Candle | null = null
  // Open bucket ts → times it was delivered while still open. Twice means the
  // bar is moving in place, and only an update can take it there.
  const openSeen = new Map<number, number>()

  const noteStreamed = (candles: Array<Candle>) => {
    for (const c of candles) {
      if (newestStreamed === null || c.ts >= newestStreamed.ts) {
        newestStreamed = c
      }
    }
  }

  const stop = listen(
    (cb) => client.subscribeCandles(d.pair, d.timeframe, d.country, cb),
    (u: CandleUpdate) => {
      if (!u?.candles?.length) return
      const now = clock()
      const last = u.candles[u.candles.length - 1]
      noteStreamed(u.candles)
      if (u.type === 'snapshot') {
        snapshotCandle = last
        if (isOpenBar(last, widthMs, now)) {
          openSeen.set(last.ts, (openSeen.get(last.ts) ?? 0) + 1)
        }
      } else {
        // type === 'update'
        updates++
        if (futureCandle === null && last.ts > now + CLOCK_SKEW_MS) {
          futureCandle = { candle: last, at: now }
        }
        if (isOpenBar(last, widthMs, now)) {
          const n = (openSeen.get(last.ts) ?? 0) + 1
          openSeen.set(last.ts, n)
          if (n >= 2 && formingCandle === null) formingCandle = last
        }
      }
    },
  )
  let quiet: CheckResult | null = null
  try {
    await waitFor(
      () => snapshotCandle !== null && formingCandle !== null,
      timeoutMs,
    )
    if (!formingCandle && !futureCandle) {
      quiet = await explainNoFormingBar(d, {
        updates: () => updates,
        newestStreamed: () => newestStreamed,
        windowMs: timeoutMs,
        behindMs: opts.behindMs ?? BEHIND_MS,
        patienceMs: opts.patienceMs,
      })
    }
  } finally {
    stop()
  }

  const snapshot: CheckResult = snapshotCandle
    ? validateCandle(snapshotCandle).ok
      ? pass(`last ts=${(snapshotCandle as Candle).ts}`)
      : failed(
          `invalid snapshot candle: ${validateCandle(snapshotCandle).errors[0]}`,
        )
    : quiet === NO_TURN
      ? NO_TURN
      : failed(`no snapshot within ${timeoutMs / 1000}s`)

  let forming: CheckResult
  if (futureCandle) {
    const { candle, at } = futureCandle as { candle: Candle; at: number }
    forming = failed(
      `update carried a bar that starts in the future (ts ${barTime(candle.ts)}, ` +
        `received ${new Date(at).toISOString()}): mis-aligned ts?`,
    )
  } else if (formingCandle) {
    forming = validateCandle(formingCandle).ok
      ? pass(`forming ts=${(formingCandle as Candle).ts}`)
      : failed(
          `invalid forming candle: ${validateCandle(formingCandle).errors[0]}`,
        )
  } else {
    forming = quiet ?? failed('no forming bar')
  }

  return { snapshot, forming }
}

/**
 * Nothing formed in the window. Either the stream is broken, or the market
 * gave it nothing to deliver, and the two look identical from the socket. The
 * venue's own REST bars tell them apart: if it traded in a bar newer than
 * anything the stream delivered, or traded more in the newest one, the stream
 * missed it. If not, there was nothing to miss.
 *
 * The stream goes on while they are read, and gets a moment to catch up: a
 * venue without one is asked every few seconds, and Kalshi says no to a cloud
 * machine about every second time.
 *
 * It was made for Upbit's exchange in Singapore, whose BTC-USDT had not traded in
 * eight days (17 December 2026): a check that demanded a moving bar failed every
 * night on a connector that was working.
 */
async function explainNoFormingBar(
  d: LiveDriver,
  stream: {
    updates: () => number
    newestStreamed: () => Candle | null
    windowMs: number
    behindMs: number
    patienceMs?: number
  },
): Promise<CheckResult> {
  let bars: Array<Candle>
  try {
    bars = await onceFree(
      () => d.fetchHistory(d.pair, d.timeframe, IDLE_PROBE_BARS, d.country),
      stream.patienceMs,
    )
  } catch (e) {
    if (hadNoTurn(d, e)) return NO_TURN
    return failed(
      `no forming bar, and REST could not be read to tell an idle market ` +
        `from a dead stream: ${errMsg(e)}`,
    )
  }

  let newestTraded: Candle | null = null
  for (const bar of bars) {
    if (bar.volume > 0 && (newestTraded === null || bar.ts > newestTraded.ts)) {
      newestTraded = bar
    }
  }

  const has = (traded: Candle): boolean => {
    const streamed = stream.newestStreamed()
    if (streamed === null || traded.ts > streamed.ts) return false
    return (
      traded.ts < streamed.ts ||
      traded.volume <= streamed.volume * (1 + VOLUME_ROUNDING)
    )
  }
  const traded = newestTraded
  if (traded) await waitFor(() => has(traded), stream.behindMs)
  const updates = stream.updates()
  if (traded && !has(traded)) {
    return failed(
      `the venue traded in the ${barTime(traded.ts)} bar but the stream ` +
        `never delivered it` +
        (updates > 0
          ? ' (updates arrived: close-only or mis-aligned ts?)'
          : ''),
    )
  }

  const level =
    newestTraded === null
      ? 'no traded bar'
      : `newest traded bar ${barTime(newestTraded.ts)}`
  if (updates === 0) {
    return idle(
      `no trades in ${stream.windowMs / 1000}s (${level}), so no bar could form`,
    )
  }
  return idle(
    `${updates} update(s) but no bar moved twice while open: too thin to ` +
      `observe (${level}, the stream has it)`,
  )
}

/** Run every check for one connector and return a populated results row. */
export async function runConnectorChecks(
  d: LiveDriver,
): Promise<ConnectorResults> {
  const restHistory = await checkRestHistory(d)

  // Fresh client per stream check keeps WS state isolated and avoids one
  // connector's reconnect churn bleeding into the next assertion.
  const tickerClient = d.makeClient()
  let tickerStream: CheckResult
  try {
    tickerStream = await checkTicker(tickerClient, d)
  } finally {
    await tickerClient.destroy()
  }

  const bookClient = d.makeClient()
  let orderbookStream: CheckResult
  try {
    orderbookStream = await checkOrderbook(bookClient, d)
  } finally {
    await bookClient.destroy()
  }

  const candleClient = d.makeClient()
  let candleSnapshot: CheckResult
  let candleFormingUpdate: CheckResult
  try {
    const r = await checkCandles(candleClient, d)
    candleSnapshot = r.snapshot
    candleFormingUpdate = r.forming
  } finally {
    await candleClient.destroy()
  }

  return {
    name: d.name,
    restHistory,
    tickerStream,
    orderbookStream,
    candleSnapshot,
    candleFormingUpdate,
  }
}

const CHECK_COLUMNS: Array<{ key: keyof ConnectorResults; label: string }> = [
  { key: 'restHistory', label: 'REST hist' },
  { key: 'tickerStream', label: 'ticker' },
  { key: 'orderbookStream', label: 'book' },
  { key: 'candleSnapshot', label: 'candle snap' },
  { key: 'candleFormingUpdate', label: 'forming bar' },
]

/** Render a greppable per-connector pass/fail matrix for the nightly run. */
export function formatMatrix(rows: Array<ConnectorResults>): string {
  const nameW = Math.max(9, ...rows.map((r) => r.name.length))
  const header =
    'connector'.padEnd(nameW) +
    '  ' +
    CHECK_COLUMNS.map((c) => c.label.padEnd(12)).join('')
  const lines = [header, '-'.repeat(header.length)]

  for (const r of rows) {
    const cells = CHECK_COLUMNS.map((c) => {
      const res = r[c.key] as CheckResult
      return (res.ok ? (res.idle ? 'IDLE' : 'PASS') : 'FAIL').padEnd(12)
    }).join('')
    lines.push(r.name.padEnd(nameW) + '  ' + cells)
  }

  // Detail lines for any failures so the nightly log explains itself, and
  // for every IDLE cell, because "nothing to observe" is a claim about the
  // venue that a reader should be able to check.
  const failures: Array<string> = []
  const idles: Array<string> = []
  for (const r of rows) {
    for (const c of CHECK_COLUMNS) {
      const res = r[c.key] as CheckResult
      if (!res.ok) failures.push(`  ✗ ${r.name} / ${c.label}: ${res.info}`)
      else if (res.idle) idles.push(`  ~ ${r.name} / ${c.label}: ${res.info}`)
    }
  }
  if (failures.length) {
    lines.push('', 'failures:', ...failures)
  }
  if (idles.length) {
    lines.push('', 'idle (not observable, not failed):', ...idles)
  }

  return lines.join('\n')
}

/** All check results across a row, flattened — for assertion convenience. */
export function rowFailures(r: ConnectorResults): Array<string> {
  const out: Array<string> = []
  for (const c of CHECK_COLUMNS) {
    const res = r[c.key] as CheckResult
    if (!res.ok) out.push(`${c.label}: ${res.info}`)
  }
  return out
}
