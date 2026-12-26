// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The small line of a coin in a list: up, down, or asleep.
 *
 * It is drawn from the price, and stands for the market cap: the supply of a
 * launchpad coin is fixed when it is minted, so the two have one shape.
 *
 * No feed sends the history of a whole list. What the list does send, every
 * time it is read, is the price now and how far it moved in five minutes and
 * in an hour. That is a line of three points on the first read, and every read
 * after it adds one. The bars of a coin (`coin-preview.ts`) take the place of
 * all of that up to the moment they were read.
 */
import { ageMsOf, changeIn } from './coin-facts'
import { isDrained } from './verdict'
import type {
  LaunchpadChart,
  LaunchpadFlowWindow,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'

const MINUTE = 60_000
/** What the line of a launchpad coin covers, or its life when that is less. */
export const TREND_MS = 60 * MINUTE

/** A day of the hourly prices that a large coin comes with. */
const DAY_POINTS = 25

/** Less than this either way, in per cent, and it is going nowhere. */
const FLAT_PERCENT = 1

export type CoinPoint = readonly [at: number, price: number]

export type CoinTrend = {
  points: ReadonlyArray<CoinPoint>
  /** From one end of the line to the other. */
  percent: number
  tone: 'up' | 'down' | 'flat'
  /** What it covers. */
  since: 'launch' | 'h1' | 'h24'
}

// ── What it is worth ─────────────────────────────────────────────────

/** Everything went out of its pool, and the feed stopped giving it a price. */
const lostEverything = (token: LaunchpadToken): boolean =>
  token.priceUsd === null && isDrained(token)

/** The whole coin in dollars. Null when nobody can say. */
export function worthOf(token: LaunchpadToken): number | null {
  return (
    token.marketCapUsd ?? token.fdvUsd ?? (lostEverything(token) ? 0 : null)
  )
}

const priceOf = (token: LaunchpadToken): number | null =>
  token.priceUsd ?? (lostEverything(token) ? 0 : null)

// ── The points of a list ─────────────────────────────────────────────

/** What a coin says about its last hour the first time it is seen. */
function firstPoints(token: LaunchpadToken, at: number): Array<CoinPoint> {
  const price = priceOf(token)
  if (price === null) return []
  const points: Array<CoinPoint> = []
  const age = ageMsOf(token, at)
  const windows: Array<[LaunchpadFlowWindow, number]> = [
    ['h1', TREND_MS],
    ['m5', 5 * MINUTE],
  ]
  for (const [id, ms] of windows) {
    const percent = changeIn(token, id)
    if (percent === null || percent <= -100) continue
    // A coin younger than the window answers it with its whole life.
    const back = at - (age === null ? ms : Math.min(age, ms))
    const last = points.at(-1)
    if (back < at && (!last || back > last[0])) {
      points.push([back, price / (1 + percent / 100)])
    }
  }
  points.push([at, price])
  return points
}

/** The points of a coin after one more read of its list. */
export function addPoint(
  known: ReadonlyArray<CoinPoint>,
  token: LaunchpadToken,
  at: number,
): ReadonlyArray<CoinPoint> {
  const last = known.at(-1)
  if (!last) return firstPoints(token, at)
  const price = priceOf(token)
  if (price === null || at <= last[0]) return known
  return [...since(known, at - TREND_MS), [at, price]]
}

/** From there on, starting at what it was worth then. */
function since(
  points: ReadonlyArray<CoinPoint>,
  from: number,
): Array<CoinPoint> {
  const next = points.findIndex(([at]) => at > from)
  if (next <= 0) return next === 0 ? [...points] : []
  return [[from, points[next - 1][1]], ...points.slice(next)]
}

// ── The line ─────────────────────────────────────────────────────────

/** Nobody traded between two bars, so the price stood still there. */
function pointsOfBars(
  { bars, barMs }: LaunchpadChart,
  readAt: number,
): Array<CoinPoint> {
  if (bars.length === 0) return []
  const points: Array<CoinPoint> = [[bars[0].time, bars[0].open]]
  let [end, price] = points[0]
  for (const bar of bars) {
    if (bar.time > end) points.push([bar.time, price])
    end = Math.min(bar.time + barMs, readAt)
    price = bar.close
    points.push([end, price])
  }
  if (readAt > end) points.push([readAt, price])
  return points
}

function toTrend(
  points: ReadonlyArray<CoinPoint>,
  span: CoinTrend['since'],
): CoinTrend | null {
  const first = points.at(0)
  const last = points.at(-1)
  if (!first || !last || last[0] <= first[0] || first[1] <= 0) return null
  const percent = (last[1] / first[1] - 1) * 100
  const tone =
    Math.abs(percent) < FLAT_PERCENT ? 'flat' : percent > 0 ? 'up' : 'down'
  return { points, percent, tone, since: span }
}

export function trendOf(
  token: LaunchpadToken,
  /** What its list has said about it, read after read. */
  seen: ReadonlyArray<CoinPoint>,
  chart: LaunchpadChart | null,
  chartReadAt: number,
): CoinTrend | null {
  if (token.stage === 'legendary') return dayOf(token)
  const bars = chart ? pointsOfBars(chart, chartReadAt) : []
  const points =
    bars.length > 0
      ? [...bars, ...seen.filter(([at]) => at > chartReadAt)]
      : seen
  const last = points.at(-1)
  if (!last) return null
  const drawn = since(points, last[0] - TREND_MS)
  // The bars of a coin stop where its price does.
  if (last[1] > 0 && lostEverything(token)) drawn.push([last[0], 0])
  const age = ageMsOf(token, last[0])
  return toTrend(drawn, age !== null && age < TREND_MS ? 'launch' : 'h1')
}

/**
 * By the hour, which is how the source of the large coins counts. Its hours
 * run a few behind its price, so where the day began is worked out from the
 * per cent of the row: the line always agrees with the number beside it.
 */
function dayOf(token: LaunchpadToken): CoinTrend | null {
  const hours = (token.history?.week ?? []).slice(1 - DAY_POINTS)
  const percent = token.flow.h24?.priceChangePercent ?? null
  const now = hours.at(-1)
  if (now === undefined || percent === null || percent <= -100) return null
  const prices = [now / (1 + percent / 100), ...hours]
  return {
    points: prices.map((price, hour) => [hour, price] as const),
    percent,
    tone: percent < 0 ? 'down' : 'up',
    since: 'h24',
  }
}

// ── As a path ────────────────────────────────────────────────────────

/**
 * The scale never closes in further than this share of the price: what moved
 * two per cent is not a mountain. A large coin moves less, and so does its.
 */
const ROOM = 0.16
const DAY_ROOM = 0.04
const EDGE = 2

export function trendPath(
  { points, since: span }: CoinTrend,
  width: number,
  height: number,
): string {
  const prices = points.map(([, price]) => price)
  const low = Math.min(...prices)
  const high = Math.max(...prices)
  const middle = (low + high) / 2
  const room = middle * (span === 'h24' ? DAY_ROOM : ROOM)
  const tall = Math.max(high - low, room) || 1
  const [from] = points[0]
  const wide = points[points.length - 1][0] - from
  return points
    .map(([at, price], i) => {
      const x = EDGE + ((at - from) / wide) * (width - EDGE * 2)
      const y = height / 2 + ((middle - price) / tall) * (height - EDGE * 2)
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join('')
}
