// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the signal beside the exchange says: is data arriving, and from how far.
 *
 * It is one drawing for both questions, because a trader only ever has one:
 * can I believe the price I am looking at. No React here, so the ladder can be
 * tested as a table.
 */
import type { VenueLatency } from '@pairlens/market-engine/latency'

import type { MarketDataStatus } from '@/lib/market-data-provider'
import type { StreamHealth } from '@/lib/stream-health'

export type ConnectionState =
  'live' | 'connecting' | 'delayed' | 'stalled' | 'nodata' | 'offline'

/**
 * `status` only says that a plugin serves market data. It stays `connected`
 * while every socket behind it is silent, so what is delivered outranks it: an
 * app that comes back from sleep must not say Live over frozen prices.
 *
 * - `delayed` is the warning that arrives while the socket is still open. On a
 *   weak link frames keep trickling in late, and waiting for the connection to
 *   drop would be waiting for the last moment the warning is worth anything.
 * - `nodata` is a pair the exchange does not carry. Nothing is being retried,
 *   so "Reconnecting" would promise a recovery that is not coming.
 */
export function connectionState({
  status,
  pluginsReady,
  health,
  waiting,
  unavailable,
}: {
  status: MarketDataStatus
  /** The connectors have finished starting. Before that nobody is offline. */
  pluginsReady: boolean
  health: StreamHealth
  /** Prices were asked for a while ago and not one has arrived yet. */
  waiting: boolean
  unavailable: boolean
}): ConnectionState {
  if (status !== 'connected') {
    return status === 'connecting' || !pluginsReady ? 'connecting' : 'offline'
  }
  if (health === 'stale') return 'stalled'
  if (health === 'degraded') return 'delayed'
  if (unavailable) return 'nodata'
  return waiting ? 'connecting' : 'live'
}

/** The states that mean the price on screen may not be the price. */
export function isTrouble(state: ConnectionState): boolean {
  return state === 'delayed' || state === 'stalled'
}

export type RoundTrip = { ms: number; fastestMs: number; estimated: boolean }

/**
 * An estimate needs a few trades behind it. The first ones are read while the
 * board is still being built, and every fresh start used to open on an amber
 * "956ms" that was gone five seconds later.
 */
const MIN_ESTIMATE_SAMPLES = 3

/**
 * The number worth showing, or null when there is none. An estimate moves with
 * every trade, so it is rounded to what it can really claim: tens.
 */
export function shownRoundTrip(latency: VenueLatency | null): RoundTrip | null {
  if (!latency) return null
  if (latency.source === 'roundtrip') {
    return {
      ms: latency.medianMs,
      fastestMs: latency.bestMs,
      estimated: false,
    }
  }
  if (latency.samples < MIN_ESTIMATE_SAMPLES) return null
  const ms = Math.round(latency.medianMs / 10) * 10
  // The clock correction overshot. "0 ms" is not an answer.
  if (ms === 0) return null
  return { ms, fastestMs: latency.bestMs, estimated: true }
}

/**
 * Past this a round trip stops being geography and starts being a problem. An
 * exchange on your own continent answers in under 150ms and an Asian one from
 * Europe in 200 to 350, so an ordinary ocean is never dressed as a warning.
 */
const SLOW_MS = 400

export function isSlow(trip: RoundTrip | null): boolean {
  return trip !== null && trip.ms > SLOW_MS
}

export const SIGNAL_BARS = 4

/** How many of the four bars are lit. */
export function litBars(
  state: ConnectionState,
  trip: RoundTrip | null,
): number {
  if (state === 'delayed') return 1
  if (state !== 'live') return 0
  // Live with no number: data is arriving on time, which is all a full signal
  // ever claims.
  if (!trip || trip.ms <= 150) return 4
  if (trip.ms <= SLOW_MS) return 3
  return trip.ms <= 900 ? 2 : 1
}

/** "286" and "ms", "1.2" and "s", and "~290" for an estimate. */
export function roundTripParts(
  ms: number,
  estimated = false,
): { figure: string; unit: string } {
  const figure = ms >= 1000 ? (ms / 1000).toFixed(1) : String(ms)
  return {
    figure: estimated ? `~${figure}` : figure,
    unit: ms >= 1000 ? 's' : 'ms',
  }
}
