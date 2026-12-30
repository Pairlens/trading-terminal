// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Bitcoin, up or down? What the windows of that kind have in common. */

import type { PredictionEventSummary } from '@pairlens/shared/instrument-types'

/**
 * Windows pulled per series.
 *
 * Small on purpose. A scanner cares about the window that is trading and the
 * one after it; the twenty after that are unpriced placeholders that would
 * push the live row off the board. Eight leaves room for the stale rows the
 * clock filter drops.
 */
export const UPDOWN_SERIES_LIMIT = 8

/** The venue's word for the side that pays when the price goes up. */
const UP_LABELS = new Set(['up', 'yes', 'higher', 'above'])
/** …and for the side that pays when it goes down. */
const DOWN_LABELS = new Set(['down', 'no', 'lower', 'below'])

/**
 * Which side an outcome label names, or 'unknown'.
 *
 * Both venues label the two sides in their own vocabulary — Polymarket
 * 'Up'/'Down', Kalshi 'YES'/'NO' — and a third venue could ship 'Higher'. What
 * is NOT allowed is a positional guess dressed as a reading, so an unrecognised
 * pair falls back to order at the one call site that can see both labels.
 */
export function sideOf(label: string): 'up' | 'down' | 'unknown' {
  const normalized = label.trim().toLowerCase()
  if (UP_LABELS.has(normalized)) return 'up'
  if (DOWN_LABELS.has(normalized)) return 'down'
  return 'unknown'
}

/** `data.chain.link/streams/btc-usd-twap-60s-streams`: base, quote, window. */
const CHAINLINK_STREAM =
  /^data\.chain\.link\/streams\/([a-z0-9]+)-([a-z]+)(?:-twap-(\d+s))?\b/

/**
 * The settlement source the market itself states, or undefined.
 *
 * Polymarket publishes it as a URL. A Chainlink stream is spelled out, because
 * which stream it is decides the contract: the 60-second average and the spot
 * price of the same pair are two numbers. Any other address is named by its
 * host, which is less than a trader would like and still true, where a guess
 * from the series would not be.
 */
export function statedSource(stated: unknown): string | undefined {
  if (typeof stated !== 'string') return undefined
  const address = /^https?:\/\/(?:www\.)?(\S+)$/.exec(stated.trim())?.[1]
  if (!address) return undefined
  const stream = CHAINLINK_STREAM.exec(address)
  if (!stream) return address.split('/')[0]
  const [, base, quote, twap] = stream
  const pair = `${base}/${quote}`.toUpperCase()
  return `Chainlink ${pair}${twap ? ` ${twap} TWAP` : ''}`
}

/**
 * Windows still open, soonest to settle first.
 *
 * The clock is the filter, not the venue's own `closed` flag: gamma orders its
 * listing by volume and answers with contracts that settled months ago and
 * were never flipped, which on a board sorted by urgency arrive at the top.
 */
export function openWindows(
  events: Array<PredictionEventSummary>,
  now: number,
): Array<PredictionEventSummary> {
  return events
    .filter((event) => (event.upDown?.closesMs ?? 0) > now)
    .sort((a, b) => (a.upDown?.closesMs ?? 0) - (b.upDown?.closesMs ?? 0))
}
