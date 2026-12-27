// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beat } from './beat'

export type ThrottleMode = 'performance' | 'balanced' | 'energy-saver'

export type ThrottleConfig = {
  candles: number
  ticker: number
  orderbook: number
  trades: number
}

/** Streams the throttle knows how to rate-limit. */
export type ThrottleStream = keyof ThrottleConfig

/**
 * `trades` is pinned to 0 in every mode, and must stay that way.
 *
 * This throttle is lossy on purpose: a queued frame is REPLACED by the next
 * arrival (`pending = data`), because for candles, ticker and orderbook each
 * frame supersedes the last — dropping intermediates just skips redundant
 * paints of state that was about to be overwritten anyway.
 *
 * A trade frame is not state, it is an event: every frame is a distinct
 * execution that no later frame contains. Throttling it would silently delete
 * prints from the tape, and a tape with holes is worse than no tape. Consumers
 * bound their own render cost instead by buffering arrivals and publishing on
 * a fixed cadence (see use-trades-stream), which costs nothing per trade and
 * loses nothing.
 */
const CONFIGS: Record<ThrottleMode, ThrottleConfig> = {
  performance: { candles: 0, ticker: 0, orderbook: 0, trades: 0 },
  balanced: { candles: 500, ticker: 250, orderbook: 250, trades: 0 },
  'energy-saver': { candles: 2000, ticker: 1000, orderbook: 1000, trades: 0 },
}

/**
 * Streams whose frames wait for the next beat even when they come after a
 * silence, instead of going out the moment they arrive.
 *
 * A list holds one ticker per row and most rows trade less than once every
 * interval, so nearly all of their frames come after a silence: each was a
 * render of its own, sixty a second on a watchlist of thirty. A price that is
 * a few hundredths of a second later is the same price. The first frame of a
 * subscription never waits, and neither do the book and the candles of the
 * chart, of which a board has one.
 */
const WAITS_FOR_BEAT: ReadonlySet<ThrottleStream> = new Set(['ticker'])

/**
 * Client-side stream throttle. Wraps callbacks with rate limiting
 * to reduce re-renders and CPU usage.
 *
 * What has to wait is handed out on the shared `beat`, so that the frames of
 * all streams reach React together and are drawn once.
 *
 * The interval is read dynamically from the current mode on every call,
 * so changing mode via setMode() takes effect immediately for all
 * existing wrapped callbacks.
 */
export class StreamThrottle {
  private mode: ThrottleMode = 'balanced'
  /** Live wrapped callbacks, each of which may have a frame waiting. */
  private reschedulers = new Set<() => void>()

  setMode(mode: ThrottleMode): void {
    if (mode === this.mode) return
    this.mode = mode
    // Queue whatever is waiting again under the new interval —
    // otherwise a frame queued under the old (slower) mode keeps its stale
    // delay after switching to a faster mode.
    for (const reschedule of this.reschedulers) reschedule()
  }

  getMode(): ThrottleMode {
    return this.mode
  }

  /**
   * Wrap a callback with throttling for the given stream type.
   *
   * The returned function carries a `cancel()` that drops the frame that is
   * waiting. Callers MUST call it on unsubscribe — otherwise that frame still
   * goes out after teardown, to the (now defunct) callback, which on a market
   * switch shows the previous pair's last tick on the new pair, and leaks the
   * callback reference.
   *
   * `options.immediate` marks frames that must never be queued and never
   * dropped. The lossiness above is right for frames that supersede each
   * other and wrong for a frame that is a different KIND of thing, arriving
   * once. The candle stream's `snapshot` is exactly that: it carries the
   * venue's REST backfill, and the chart paints no history without one. A
   * live candle update landing inside the same window replaced it in the
   * queue and it was gone for good — the chart then sat on a single forming
   * bar until the user switched pair or timeframe, which is precisely the
   * shape of a bug that reads as "sometimes". The frames most likely to
   * delete a snapshot are the ones that follow it by milliseconds, so this is
   * a race a busy venue wins often.
   *
   * The predicate is the caller's, not a payload sniff, because `snapshot`
   * does not mean the same thing on every stream: an orderbook frame is a
   * snapshot EVERY time, and marking those immediate would throttle the
   * heaviest stream in the terminal not at all.
   */
  wrap<T>(
    streamType: keyof ThrottleConfig,
    callback: (data: T) => void,
    options: { immediate?: (data: T) => boolean } = {},
  ): ((data: T) => void) & { cancel: () => void } {
    /** When the last frame went out. A first frame never has to wait. */
    let lastCall = -Infinity
    let pending: T | null = null
    /** Takes the queued delivery off the clock. Null when none is queued. */
    let unqueue: (() => void) | null = null

    const drop = () => {
      unqueue?.()
      unqueue = null
      pending = null
    }

    const fire = () => {
      unqueue = null
      if (pending !== null) {
        const data = pending
        pending = null
        lastCall = performance.now()
        callback(data)
      }
    }

    const queue = () => {
      const intervalMs = CONFIGS[this.mode][streamType]
      if (intervalMs === 0) {
        const timer = setTimeout(fire, 0)
        unqueue = () => clearTimeout(timer)
      } else {
        unqueue = beat.at(lastCall + intervalMs, fire)
      }
    }

    const reschedule = () => {
      if (!unqueue) return
      unqueue()
      queue()
    }
    this.reschedulers.add(reschedule)

    const wrapped = (data: T) => {
      // Never queued, never superseded — see `options.immediate`. Any frame
      // already queued IS superseded: a snapshot carries the whole state.
      if (options.immediate?.(data) === true) {
        drop()
        lastCall = performance.now()
        callback(data)
        return
      }

      // Read interval dynamically so mode changes take effect immediately
      const intervalMs = CONFIGS[this.mode][streamType]
      if (intervalMs === 0) {
        // Drop any frame queued under a slower mode — it's older than `data`
        // and would otherwise fire after it, delivering out of order.
        drop()
        callback(data)
        return
      }

      const now = performance.now()
      const rested = now - lastCall >= intervalMs
      const waits = lastCall !== -Infinity && WAITS_FOR_BEAT.has(streamType)

      // Not while one is queued, also when its time is up: the beat it goes
      // out on is a few hundredths of a second away, and going ahead of it
      // would keep a busy stream off the beat for good.
      if (rested && !waits && !unqueue) {
        lastCall = now
        callback(data)
      } else {
        pending = data
        if (!unqueue) queue()
      }
    }

    wrapped.cancel = () => {
      this.reschedulers.delete(reschedule)
      drop()
    }

    return wrapped
  }
}
