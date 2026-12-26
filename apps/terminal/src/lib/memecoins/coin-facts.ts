// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The figures of the coin preview that need a decision rather than a format. */
import { coinKey } from './coin-key'
import { MOST_BARS } from './preview-chart'
import type {
  LaunchpadChart,
  LaunchpadFlow,
  LaunchpadFlowWindow,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export function ageMsOf(token: LaunchpadToken, now: number): number | null {
  if (!token.createdAt) return null
  const born = Date.parse(token.createdAt)
  // A feed a second ahead of this clock is not a coin from the future.
  return Number.isFinite(born) ? Math.max(0, now - born) : null
}

// ── What it moved ────────────────────────────────────────────────────

export type CoinMove = {
  id: LaunchpadFlowWindow | 'launch' | 'week'
  percent: number
}

const SHORT: ReadonlyArray<{ id: LaunchpadFlowWindow; ms: number }> = [
  { id: 'm5', ms: 5 * MINUTE },
  { id: 'h1', ms: HOUR },
  { id: 'h6', ms: 6 * HOUR },
]

const traded = (flow: LaunchpadFlow | undefined): boolean =>
  flow !== undefined && (flow.buys + flow.sells > 0 || flow.volumeUsd > 0)

/**
 * How far it moved in a window, in per cent. Nobody traded in it: not at all.
 * Null when somebody did and the feed does not say how far.
 */
export function changeIn(
  token: LaunchpadToken,
  id: LaunchpadFlowWindow,
): number | null {
  const percent = token.flow[id]?.priceChangePercent ?? null
  return percent === null && !traded(token.flow[id]) ? 0 : percent
}

/**
 * The windows a coin is old enough to have, and since its launch.
 *
 * A mint of three minutes has no "1h": the feed answers that window with the
 * same number as the last, and three equal numbers under three names say it
 * was steady.
 */
export function movesOf(token: LaunchpadToken, now: number): Array<CoinMove> {
  if (token.stage === 'legendary') {
    const known: Array<[CoinMove['id'], number | null | undefined]> = [
      ['h1', token.flow.h1?.priceChangePercent],
      ['h24', token.flow.h24?.priceChangePercent],
      ['week', token.history?.weekChangePercent],
    ]
    return known.flatMap(([id, percent]) =>
      typeof percent === 'number' ? [{ id, percent }] : [],
    )
  }
  const age = ageMsOf(token, now)
  const moves: Array<CoinMove> = []
  for (const { id, ms } of SHORT) {
    if (age === null || age <= ms) continue
    const percent = changeIn(token, id)
    if (percent !== null) moves.push({ id, percent })
  }
  const day = token.flow.h24?.priceChangePercent ?? null
  if (day !== null) {
    moves.push({
      id: age !== null && age < DAY ? 'launch' : 'h24',
      percent: day,
    })
  }
  return moves
}

/**
 * The most the whole coin was ever worth: the top of its chart, in the money
 * of its market cap. Null for a coin older than its chart.
 */
export function peakOf(
  token: LaunchpadToken,
  { bars, barMs }: LaunchpadChart,
  readAt: number,
): number | null {
  const age = ageMsOf(token, readAt)
  const cap = token.marketCapUsd ?? token.fdvUsd
  if (!cap || !token.priceUsd || bars.length === 0) return null
  if (age === null || age > barMs * MOST_BARS) return null
  const top = Math.max(token.priceUsd, ...bars.map((bar) => bar.high))
  return (top / token.priceUsd) * cap
}

/** What was traded lately: five minutes, or the hour when those were quiet. */
export function tradedLately(token: LaunchpadToken): {
  id: LaunchpadFlowWindow
  flow: LaunchpadFlow
} | null {
  if (token.stage === 'legendary') {
    return token.flow.h24 ? { id: 'h24', flow: token.flow.h24 } : null
  }
  if (token.flow.m5 && traded(token.flow.m5)) {
    return { id: 'm5', flow: token.flow.m5 }
  }
  if (token.flow.h1) return { id: 'h1', flow: token.flow.h1 }
  return token.flow.m5 ? { id: 'm5', flow: token.flow.m5 } : null
}

// ── Look-alikes ──────────────────────────────────────────────────────

/** Letters only: a ticker can carry marks that no screen shows. */
const tickerOf = (token: LaunchpadToken) =>
  token.symbol
    .normalize('NFKC')
    .replace(/[\p{C}\p{Z}$]/gu, '')
    .toUpperCase()

/** The same picture has the same hash at the end of whatever serves it. */
function pictureOf(token: LaunchpadToken): string | null {
  if (!token.iconUrl) return null
  const file = token.iconUrl.split(/[?#]/)[0].split('/').filter(Boolean).pop()
  return file && file.length >= 20 ? file : token.iconUrl
}

export type LookAlikes = {
  count: number
  /** Whether this one was there before them. Null when nobody can tell. */
  first: boolean | null
}

/** Coins on the board with this one's ticker or its picture. */
export function lookAlikesOf(
  token: LaunchpadToken,
  board: ReadonlyArray<LaunchpadToken>,
): LookAlikes {
  const ticker = tickerOf(token)
  const picture = pictureOf(token)
  const alike = new Map<string, LaunchpadToken>()
  for (const other of board) {
    if (coinKey(other) === coinKey(token)) continue
    if (
      (ticker !== '' && tickerOf(other) === ticker) ||
      (picture !== null && pictureOf(other) === picture)
    ) {
      alike.set(coinKey(other), other)
    }
  }
  if (alike.size === 0) return { count: 0, first: null }
  const born = (coin: LaunchpadToken) =>
    coin.createdAt ? Date.parse(coin.createdAt) : NaN
  const mine = born(token)
  const theirs = [...alike.values()].map(born)
  if (theirs.some((at) => at < mine)) return { count: alike.size, first: false }
  return {
    count: alike.size,
    first: [mine, ...theirs].every(Number.isFinite) ? true : null,
  }
}
