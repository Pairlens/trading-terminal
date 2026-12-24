// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The arithmetic behind the focused up/down window: one asset, one clock, and
 * the tape running at the number it settles against.
 *
 * The scanner table beside this answers "which of thirteen windows is
 * mispriced". It is the right shape for that question and the wrong shape for
 * the one people actually open these contracts asking, which is "is BTC going
 * to be above 71,860 in four minutes". That question is a picture: a line, a
 * target, and the distance closing or opening between them.
 *
 * So this module is the geometry that picture needs. The pane keeps a rolling
 * buffer of sampled spot, seeded from minute candles so the chart has a shape
 * the moment it mounts rather than growing one from the right edge, and every
 * function here is pure over plain arrays for the same reason
 * `crypto-updown.ts` is: the y-domain rule that keeps the target line on
 * screen is worth testing against numbers, not against a rendered SVG.
 */

import type { Candle } from '@pairlens/shared/types'
import type { PredictionUpDownHorizon } from '@pairlens/shared/instrument-types'
import type { UpDownRow } from '@/lib/predictions/crypto-updown'

/** One point on the spot line. */
export type SpotPoint = { ts: number; price: number }

/**
 * The longest window the chart draws minute by minute.
 *
 * A fifteen-minute or an hourly contract fits whole. A daily one does not:
 * 1,440 minute bars is a request nobody wants. So a long window is drawn whole
 * in coarse bars while there is time left, and once it is inside this span the
 * chart moves in on the end of it, which is the only part that still decides
 * anything.
 */
export const MAX_CHART_SPAN_MS = 90 * 60_000

/** Bars asked for to seed the line, enough for either way of drawing it. */
export const CHART_SEED_BARS = 120

/**
 * How often the live tape is allowed to extend the line.
 *
 * One point a second. Fast enough to read as live, slow enough that a
 * fifteen-minute window is 900 points rather than the tens of thousands a
 * busy pair prints, and the chart is an SVG path re-laid-out on every one.
 */
export const SAMPLE_MS = 1_000

/**
 * Preferred order of the asset switcher.
 *
 * Fixed rather than sorted by volume, because the switcher is a place people
 * build muscle memory: a row of chips that reorders itself between renders is
 * a row you have to read every time. Anything the venues add that is not
 * listed here keeps its arrival order behind these.
 */
export const FOCUS_ASSET_ORDER: ReadonlyArray<string> = [
  'BTC',
  'ETH',
  'SOL',
  'XRP',
  'DOGE',
]

/** Distinct assets across the open windows, in switcher order. */
export function focusAssets(rows: ReadonlyArray<UpDownRow>): Array<string> {
  const seen: Array<string> = []
  for (const row of rows) {
    if (!seen.includes(row.meta.asset)) seen.push(row.meta.asset)
  }
  return seen.sort((a, b) => {
    const ai = FOCUS_ASSET_ORDER.indexOf(a)
    const bi = FOCUS_ASSET_ORDER.indexOf(b)
    if (ai === -1 && bi === -1) return seen.indexOf(a) - seen.indexOf(b)
    if (ai === -1) return 1
    if (bi === -1) return -1
    return ai - bi
  })
}

/**
 * The window the focus card shows: soonest to close, for the chosen asset and
 * horizon.
 *
 * Soonest, always, because that is the one with a book. Both venues list the
 * next several windows and every one but the first sits at a flat coin flip
 * with nothing behind it, so "the BTC hourly" means the one closing next and
 * never the one that opens in six hours.
 */
export function pickFocusRow(
  rows: ReadonlyArray<UpDownRow>,
  asset: string | null,
  horizon: PredictionUpDownHorizon | null,
): UpDownRow | null {
  let best: UpDownRow | null = null
  for (const row of rows) {
    if (asset !== null && row.meta.asset !== asset) continue
    if (horizon !== null && row.meta.horizon !== horizon) continue
    if (!best || row.msToClose < best.msToClose) best = row
  }
  return best
}

/**
 * What one contract pays per unit staked, Kalshi's own framing.
 *
 * A price of 8¢ is a probability AND an 11.5x payout, and the second one is
 * what makes a long shot legible: nobody reads 0.08 as "twelve to one". Undefined
 * below a cent, where the multiple runs away to numbers that describe rounding
 * rather than odds.
 */
export function payoutMultiple(price: number | undefined): number | undefined {
  if (price === undefined || !Number.isFinite(price)) return undefined
  if (price < 0.01 || price > 1) return undefined
  return 1 / price
}

/** Which side of the target the tape is on. `at` only on an exact match. */
export function sideOfTarget(
  spot: number | undefined,
  reference: number | undefined,
): 'above' | 'below' | 'at' | 'unknown' {
  if (spot === undefined || reference === undefined) return 'unknown'
  if (spot > reference) return 'above'
  if (spot < reference) return 'below'
  return 'at'
}

/**
 * Candles into the line the chart starts from, clipped to what it draws.
 *
 * Closes, each at the moment its bar ENDED, which is `barMs` after the
 * candle's own timestamp: a close is where the tape was at the end of the bar,
 * and the last seeded point has to sit continuous with the first live sample
 * or the line steps at the join. The first bar brings its open along, so the
 * line begins where the window does.
 */
export function seedSeries(
  candles: ReadonlyArray<Candle> | undefined,
  fromMs: number,
  toMs: number,
  barMs = 0,
): Array<SpotPoint> {
  if (!candles || candles.length === 0) return []
  const inside = candles
    .filter((c) => c.ts >= fromMs && c.ts <= toMs && Number.isFinite(c.close))
    .sort((a, b) => a.ts - b.ts)
  const out = inside.map((c) => ({
    ts: Math.min(c.ts + barMs, toMs),
    price: c.close,
  }))
  const first = inside[0] as Candle | undefined
  if (barMs > 0 && first && Number.isFinite(first.open)) {
    out.unshift({ ts: first.ts, price: first.open })
  }
  return out
}

/** What the chart spans, and the bars its line starts from. */
export type ChartWindow = {
  fromMs: number
  toMs: number
  seedTimeframe: '1m' | '15m'
  /** The least time between two points. The tip still follows every sample. */
  stepMs: number
}

/**
 * The stretch of time the chart draws: always up to the close, never up to
 * now. What is empty on the right is the time that is left.
 */
export function chartWindow(row: UpDownRow, now: number): ChartWindow {
  const { opensMs, closesMs } = row.meta
  const long = closesMs - opensMs > MAX_CHART_SPAN_MS
  const ending = closesMs - now <= MAX_CHART_SPAN_MS
  const fromMs = long && ending ? closesMs - MAX_CHART_SPAN_MS : opensMs
  return {
    fromMs,
    toMs: closesMs,
    seedTimeframe: long && !ending ? '15m' : '1m',
    stepMs: Math.max(SAMPLE_MS, (closesMs - fromMs) / 1200),
  }
}

/**
 * Clock labels under the chart, evenly spread and on round minutes: five for
 * an hour, four for a quarter of an hour.
 */
export function windowTicks(fromMs: number, toMs: number): Array<number> {
  const span = toMs - fromMs
  const parts = [4, 3, 5, 2].find((n) => (span / n) % 300_000 === 0) ?? 4
  return Array.from(
    { length: parts + 1 },
    (_, i) => fromMs + (span * i) / parts,
  )
}

/**
 * Append a live sample, drop what has scrolled off the left, and refuse a
 * point that would move the line backwards.
 *
 * Returns the SAME array when nothing changed, which the pane leans on: this
 * runs on a one-second timer under a chart that re-lays-out its path on every
 * new reference, and a tape that has printed the same price twice is not a
 * reason to redraw.
 */
export function appendSample(
  series: ReadonlyArray<SpotPoint>,
  sample: SpotPoint,
  fromMs: number,
  stepMs = 0,
): Array<SpotPoint> {
  const last = series[series.length - 1] as SpotPoint | undefined
  const before = series[series.length - 2] as SpotPoint | undefined
  if (last && sample.ts <= last.ts) {
    if (last.price === sample.price) return series as Array<SpotPoint>
    // Same second, new price: replace rather than append, so the series stays
    // strictly increasing in time and the path has no zero-width segment.
    const next = series.slice(0, -1)
    next.push({ ts: last.ts, price: sample.price })
    return next
  }
  const next = series.filter((point) => point.ts >= fromMs)
  // Closer together than the chart can show: the tip moves, the line does not
  // gain a point. A day-long window would collect eighty thousand of them.
  if (last && before && last.ts - before.ts < stepMs) next.pop()
  next.push(sample)
  return next
}

export type SeriesBounds = { min: number; max: number }

/**
 * The y-domain, and the one rule that matters: the target is always on it.
 *
 * A window whose tape has run well clear of its reference would otherwise draw
 * the target line off the top of the box, which is the single most misleading
 * thing this chart could do — the distance to the target IS the subject, and a
 * chart that crops it out shows a price going up with nothing to go up
 * against. Padding is a share of the range, wide enough for the target's own
 * label to stand on either side of its line, with a floor so a dead-flat
 * minute does not divide by zero and draw a line of infinite thickness.
 */
export function seriesBounds(
  points: ReadonlyArray<SpotPoint>,
  reference: number | undefined,
): SeriesBounds | null {
  let min = Infinity
  let max = -Infinity
  for (const point of points) {
    if (point.price < min) min = point.price
    if (point.price > max) max = point.price
  }
  if (reference !== undefined && Number.isFinite(reference)) {
    if (reference < min) min = reference
    if (reference > max) max = reference
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  const span = max - min
  // A tenth of a basis point of the level, when the range is zero. Small
  // enough that the line reads as flat, non-zero so the projection is defined.
  const pad = span > 0 ? span * 0.2 : Math.max(Math.abs(max) * 1e-5, 1e-8)
  return { min: min - pad, max: max + pad }
}

/**
 * Points to an SVG path in a `width` x `height` box.
 *
 * Returns an empty string for anything unplottable — one point, a degenerate
 * domain, a zero-size box — because an `<path d="">` renders nothing, where a
 * path built from NaN renders a console full of warnings.
 */
export function seriesPath(
  points: ReadonlyArray<SpotPoint>,
  bounds: SeriesBounds,
  fromMs: number,
  toMs: number,
  width: number,
  height: number,
): string {
  if (points.length < 2 || width <= 0 || height <= 0) return ''
  const spanMs = toMs - fromMs
  const spanY = bounds.max - bounds.min
  if (spanMs <= 0 || spanY <= 0) return ''
  let d = ''
  for (const [index, point] of points.entries()) {
    const x = ((point.ts - fromMs) / spanMs) * width
    const y = height - ((point.price - bounds.min) / spanY) * height
    d += `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`
  }
  return d
}

/**
 * The line with a point added wherever it crosses the target, so each side can
 * be filled on its own without the two fills overlapping at the crossing.
 */
export function withCrossings(
  points: ReadonlyArray<SpotPoint>,
  reference: number,
): Array<SpotPoint> {
  const out: Array<SpotPoint> = []
  for (const point of points) {
    const last = out[out.length - 1] as SpotPoint | undefined
    if (
      last &&
      (last.price - reference) * (point.price - reference) < 0 &&
      point.ts > last.ts
    ) {
      const share = (reference - last.price) / (point.price - last.price)
      out.push({
        ts: last.ts + (point.ts - last.ts) * share,
        price: reference,
      })
    }
    out.push(point)
  }
  return out
}

/**
 * The two shapes of the chart: what stood above the target and what hung below
 * it, each closed on the target's own line. Empty when that side never was.
 */
export function targetShapes(
  points: ReadonlyArray<SpotPoint>,
  reference: number,
  bounds: SeriesBounds,
  fromMs: number,
  toMs: number,
  width: number,
  height: number,
): { above: string; below: string } {
  if (points.length < 2 || !(toMs > fromMs)) return { above: '', below: '' }
  const line = withCrossings(points, reference)
  const base = priceToY(reference, bounds, height).toFixed(2)
  const x = (ts: number) =>
    (((ts - fromMs) / (toMs - fromMs)) * width).toFixed(2)
  const shape = (side: (price: number) => number) => {
    if (!line.some((point) => side(point.price) !== reference)) return ''
    const edge = line
      .map(
        (point) =>
          `L${x(point.ts)} ${priceToY(side(point.price), bounds, height).toFixed(2)}`,
      )
      .join('')
    return `M${x(line[0].ts)} ${base}${edge}L${x(line[line.length - 1].ts)} ${base}Z`
  }
  return {
    above: shape((price) => Math.max(price, reference)),
    below: shape((price) => Math.min(price, reference)),
  }
}

/** Where a price sits in the box, top-down. Clamped so a stale seed cannot escape. */
export function priceToY(
  price: number,
  bounds: SeriesBounds,
  height: number,
): number {
  const span = bounds.max - bounds.min
  if (span <= 0 || height <= 0) return height / 2
  const y = height - ((price - bounds.min) / span) * height
  return Math.min(Math.max(y, 0), height)
}

/** What a print is, as far as the flow summary is concerned. */
export type FlowPrint = { side: 'buy' | 'sell'; price: number; size: number }

export type TapeFlow = {
  /** Notional bought, in quote currency. */
  buyUsd: number
  sellUsd: number
  /** Buys as a share of both sides, 0..1. Null when nothing has printed. */
  buyShare: number | null
  /** The largest single print, which is what the row bars are drawn against. */
  maxUsd: number
}

const EMPTY_FLOW: TapeFlow = {
  buyUsd: 0,
  sellUsd: 0,
  buyShare: null,
  maxUsd: 0,
}

/**
 * The tape summed into the only two numbers a prediction trader wants from it.
 *
 * A short-dated up/down contract does not care what price a print went off at:
 * every print in the last minute is within a few cents of the last, so a column
 * of prices is five near-identical numbers and no information. What decides the
 * window is which side is pushing and how much money is behind it — a buy moves
 * the tape toward Up settling, a sell toward Down.
 *
 * Notional rather than base size, because "0.7" and "6.2" are not comparable
 * across assets and dollars are.
 */
export function tapeFlow(prints: ReadonlyArray<FlowPrint>): TapeFlow {
  if (prints.length === 0) return EMPTY_FLOW
  let buyUsd = 0
  let sellUsd = 0
  let maxUsd = 0
  for (const print of prints) {
    const usd = print.price * print.size
    if (!Number.isFinite(usd) || usd <= 0) continue
    if (print.side === 'buy') buyUsd += usd
    else sellUsd += usd
    if (usd > maxUsd) maxUsd = usd
  }
  const total = buyUsd + sellUsd
  return {
    buyUsd,
    sellUsd,
    // Null rather than 0.5 on an empty tape: "no prints" and "perfectly
    // balanced" are the same picture and must not be the same number.
    buyShare: total > 0 ? buyUsd / total : null,
    maxUsd,
  }
}

/**
 * How wide a print's bar is, against the largest one on screen.
 *
 * A floor of 4%, so the smallest print is still a mark rather than nothing: the
 * bar's job is comparison, and a row that renders as empty reads as a row that
 * failed to load.
 */
export function printBarFraction(usd: number, maxUsd: number): number {
  if (!(maxUsd > 0) || !Number.isFinite(usd) || usd <= 0) return 0.04
  return Math.min(Math.max(usd / maxUsd, 0.04), 1)
}

/**
 * Decimals for a price on this card, from the size of the price itself: a gap
 * is written with as many as the number it is the gap to.
 */
export function spotDecimals(level: number): number {
  const size = Math.abs(level)
  return size >= 100 ? 2 : size >= 1 ? 4 : 6
}

/** A price or a gap in digits alone. The pane already says it is dollars. */
export function spotText(value: number, level = value): string {
  const digits = spotDecimals(level)
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}
