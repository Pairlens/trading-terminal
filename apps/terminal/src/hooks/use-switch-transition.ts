// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useReducer, useState } from 'react'

/**
 * How long a pane may keep showing the previous stream's payload while the new
 * one loads. Generous enough to cover a slow connector's first snapshot, short
 * enough that a venue which never answers stops passing another venue's book
 * off as its own.
 */
const DEFAULT_RETAIN_MS = 6_000

/**
 * What a pane shows of its stream: the newest payload, or the last one of the
 * stream before while the new one has not answered.
 */
export class HeldPayload<T> {
  switching = false
  /** The venue changed, not just the pair. */
  marketChanged = false
  display: T | null
  #market: string
  #pairKey: string
  /** The last payload taken in. Kept when `display` is dropped, so that an old
   *  one handed over once more is never taken for an answer. */
  #adopted: T | null

  constructor(market: string, pairKey: string, data: T | null) {
    this.#market = market
    this.#pairKey = pairKey
    this.#adopted = data
    this.display = data
  }

  /** One render's worth of props. */
  read(market: string, pairKey: string, data: T | null): void {
    if (market !== this.#market || pairKey !== this.#pairKey) {
      this.marketChanged = market !== this.#market
      this.#market = market
      this.#pairKey = pairKey
      // Only worth dimming if there is a previous payload to show.
      this.switching = this.display != null
    }
    // A genuinely fresh payload crossfades back to live.
    if (data != null && data !== this.#adopted) {
      this.#adopted = data
      this.display = data
      this.switching = false
    }
  }

  /** Gives up on a stream that never answered. False when it has. */
  drop(): boolean {
    if (!this.switching) return false
    this.switching = false
    this.display = null
    return true
  }
}

/**
 * Drives the dim-stale→crossfade switch transition for market-data panes (see
 * `PaneTransition`).
 *
 * The market-data stream hooks null out their payload the instant the active
 * stream (venue or pair) changes, so the new stream's first snapshot can't be
 * confused with the previous one. Rendered naively, that makes a pane flash to
 * an empty loading spinner on every switch. This hook instead RETAINS the last
 * non-null payload and reports a `phase`:
 *
 *  - `'switching'` — the stream changed and a fresh payload for it hasn't
 *    arrived yet. Render `display` (the previous stream's data) dimmed.
 *  - `'live'` — a fresh payload has arrived (or we never had one). Render
 *    normally and crossfade back to full opacity.
 *
 * On a cold start (no prior payload) `phase` stays `'live'` so the pane shows
 * its own loading state instead of dimming an empty box.
 *
 * Retention is bounded. A venue that never answers — the pair isn't listed
 * there, the socket is refused — used to leave the order book rendering the
 * PREVIOUS venue's prices indefinitely, dimmed but otherwise indistinguishable
 * from live depth on the venue named in the top bar. After `retainMs` the
 * retained payload is dropped and the pane falls through to its own empty
 * state, which can tell the truth.
 *
 * The switch is keyed on venue AND pair for the same reason: changing pair
 * within one venue swaps the stream just as completely, and keying on the venue
 * alone left the previous pair's book on screen under the new pair's name.
 *
 * Correctness note: on a switch React briefly re-renders the pane with the NEW
 * key but the OLD (not-yet-nulled) payload still referentially identical to
 * what we already adopted. `HeldPayload` sees the switch during that render and
 * only adopt a payload whose identity actually changed, so that stale frame
 * can't prematurely clear the `'switching'` state.
 *
 * It is adopted in the render that brings it, not in an effect after it: this
 * runs on every book update, and an effect that sets state made the whole pane
 * render twice for each.
 */
export function useSwitchTransition<T>(
  market: string,
  pairKey: string,
  data: T | null,
  options?: { retainMs?: number },
): {
  phase: 'switching' | 'live'
  display: T | null
  /** The venue changed (not just the pair) — drives the badge's wording. */
  marketChanged: boolean
} {
  const retainMs = options?.retainMs ?? DEFAULT_RETAIN_MS

  const [, renderAgain] = useReducer((count: number) => count + 1, 0)
  // Read during render (the "previous prop" pattern), so that the phase is
  // right in the same render that brings the switch or the answer.
  const [held] = useState(() => new HeldPayload<T>(market, pairKey, data))
  held.read(market, pairKey, data)

  // Runs after the render that saw the switch, so `switching` is set already;
  // the render that brings fresh data clears it, and there is nothing to drop.
  useEffect(() => {
    if (!held.switching) return
    const timer = setTimeout(() => {
      if (held.drop()) renderAgain()
    }, retainMs)
    return () => clearTimeout(timer)
  }, [held, market, pairKey, retainMs])

  return {
    phase: held.switching ? 'switching' : 'live',
    display: held.display,
    marketChanged: held.marketChanged,
  }
}
