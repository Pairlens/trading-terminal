// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Quick measure: hold Shift, drag across the chart, read the move, let go and
 * it is gone. The TradingView gesture, asked for in issue #15.
 *
 * It is NOT a drawing. The toolbar's Measure tool adds a `measure` object to
 * the chart's drawing store, which persists per pair, lands on the undo stack
 * and fires `onDrawingsChange`. A measurement that disappears on release has
 * no business in any of those, so the gesture is painted through a series
 * primitive instead (`addPrimitive`, the engine's public Canvas2D hook, drawn
 * in the same overlay pass and right after the drawings). Nothing about it is
 * saved, undone or synced.
 *
 * This file is the pure half: the numbers, their labels and the paint. The
 * pointer handling and the engine wiring live in
 * `hooks/use-chart-quick-measure.ts`.
 */

import {
  formatChartPrice,
  formatPredictionChartPrice,
} from '@/lib/format-price'

/** One end of a measurement, in data space. */
export type QuickMeasurePoint = {
  /** Bar index into the primary series. May run past either end. */
  index: number
  /** Real price (never a percentage-scale display value). */
  price: number
}

export type QuickMeasureStats = {
  priceDelta: number
  /** Null when the move starts at exactly zero and has no percentage. */
  percentChange: number | null
  /** Signed: negative when the drag ran right to left. */
  bars: number
  /** Signed wall-clock time between the two bars, in milliseconds. */
  durationMs: number
}

type TimedBar = { ts: number }

/**
 * Open time of the bar at `index`, extrapolated by the timeframe when the
 * index is past either end of the series. TradingView lets the gesture run
 * into the empty space right of the last candle, and the duration there is
 * the one the trader is asking about ("how long until this level").
 */
export function barTimeAt(
  index: number,
  bars: ReadonlyArray<TimedBar>,
  timeframeMs: number,
): number | null {
  if (bars.length === 0) return null
  const inRange = bars[index]
  if (inRange) return inRange.ts
  const step = Number.isFinite(timeframeMs) && timeframeMs > 0 ? timeframeMs : 0
  if (index < 0) return bars[0].ts + index * step
  const last = bars.length - 1
  return bars[last].ts + (index - last) * step
}

export function computeQuickMeasureStats(
  start: QuickMeasurePoint,
  end: QuickMeasurePoint,
  bars: ReadonlyArray<TimedBar>,
  timeframeMs: number,
): QuickMeasureStats {
  const priceDelta = end.price - start.price
  const percentChange =
    start.price !== 0 ? (priceDelta / Math.abs(start.price)) * 100 : null
  const startTs = barTimeAt(start.index, bars, timeframeMs)
  const endTs = barTimeAt(end.index, bars, timeframeMs)
  return {
    priceDelta,
    percentChange,
    bars: end.index - start.index,
    durationMs: startTs !== null && endTs !== null ? endTs - startTs : 0,
  }
}

const signOf = (value: number): string =>
  value > 0 ? '+' : value < 0 ? '-' : ''

/**
 * A price move, signed, at the precision the price axis shows for the level
 * the move started from.
 *
 * The decimals are read off `formatChartPrice` itself rather than restated
 * here, so this can never disagree with the axis beside it. Formatting the
 * delta by its own magnitude would print a 5-dollar move on BTC with four
 * decimals and the axis with two. The toolbar Measure tool uses a flat
 * `toFixed(2)`, which reads "+0.00" for every move on a memecoin.
 */
export function formatQuickMeasureDelta(
  delta: number,
  reference: number,
  predictionPrices: boolean,
): string {
  const magnitude = Math.abs(delta)
  if (predictionPrices) {
    return `${signOf(delta)}${formatPredictionChartPrice(magnitude)}`
  }
  const decimals =
    formatChartPrice(Math.abs(reference)).split('.')[1]?.length ?? 2
  return `${signOf(delta)}${magnitude.toFixed(decimals)}`
}

export function formatQuickMeasurePercent(percent: number | null): string {
  if (percent === null || !Number.isFinite(percent)) return ''
  return `${signOf(percent)}${Math.abs(percent).toFixed(2)}%`
}

const SECOND_MS = 1000
const MINUTE_MS = 60 * SECOND_MS
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

type DurationUnit = 'day' | 'hour' | 'minute' | 'second'

const DURATION_UNITS: ReadonlyArray<[DurationUnit, number]> = [
  ['day', DAY_MS],
  ['hour', HOUR_MS],
  ['minute', MINUTE_MS],
  ['second', SECOND_MS],
]

const unitFormatters = new Map<string, Intl.NumberFormat | null>()

function formatUnit(value: number, unit: DurationUnit, locale: string): string {
  const key = `${locale}:${unit}`
  let formatter = unitFormatters.get(key)
  if (formatter === undefined) {
    try {
      formatter = new Intl.NumberFormat(locale, {
        style: 'unit',
        unit,
        unitDisplay: 'narrow',
      })
    } catch {
      formatter = null
    }
    unitFormatters.set(key, formatter)
  }
  return formatter ? formatter.format(value) : `${value}${unit[0]}`
}

/**
 * Elapsed time in its two largest units: `1d 13h`, `4h 30m`, `45m`. Narrow
 * unit names come from `Intl`, so every locale gets its own abbreviations
 * without a catalog entry per unit.
 */
export function formatQuickMeasureDuration(ms: number, locale: string): string {
  const sign = ms < 0 ? '-' : ''
  let rest = Math.round(Math.abs(ms) / SECOND_MS) * SECOND_MS
  if (rest === 0) return formatUnit(0, 'minute', locale)

  const parts: Array<string> = []
  for (const [unit, size] of DURATION_UNITS) {
    if (parts.length === 2) break
    const count = Math.floor(rest / size)
    // A zero right after the leading unit is dropped, not printed: "1d", never
    // "1d 0h". The two units shown are always adjacent ones.
    if (count > 0) {
      parts.push(formatUnit(count, unit, locale))
      rest -= count * size
    } else if (parts.length > 0) {
      break
    }
  }
  return `${sign}${parts.join(' ')}`
}

// ── Paint ───────────────────────────────────────────────────────────

export type QuickMeasurePalette = {
  up: string
  down: string
  labelBackground: string
  labelText: string
  fontFamily: string
}

export type QuickMeasureFrame = {
  /** Pixel position of the anchor (where the drag started). */
  x1: number
  y1: number
  /** Pixel position of the live end (under the pointer). */
  x2: number
  y2: number
  /** Plot area size: the label is kept inside it. */
  width: number
  height: number
  rising: boolean
  /** First line: the price move. Second line: bars and time. */
  lines: [string, string]
}

const LABEL_FONT_PX = 11
const LABEL_LINE_PX = 14
const LABEL_PAD_X = 8
const LABEL_PAD_Y = 5
const LABEL_GAP = 6
const ARROW_HEAD = 5

function arrow(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): void {
  const length = Math.hypot(toX - fromX, toY - fromY)
  ctx.beginPath()
  ctx.moveTo(fromX, fromY)
  ctx.lineTo(toX, toY)
  ctx.stroke()
  if (length < ARROW_HEAD * 2) return
  const angle = Math.atan2(toY - fromY, toX - fromX)
  ctx.beginPath()
  ctx.moveTo(toX, toY)
  ctx.lineTo(
    toX - ARROW_HEAD * Math.cos(angle - Math.PI / 6),
    toY - ARROW_HEAD * Math.sin(angle - Math.PI / 6),
  )
  ctx.moveTo(toX, toY)
  ctx.lineTo(
    toX - ARROW_HEAD * Math.cos(angle + Math.PI / 6),
    toY - ARROW_HEAD * Math.sin(angle + Math.PI / 6),
  )
  ctx.stroke()
}

/**
 * The same visual language as the toolbar Measure tool (a tinted box with a
 * dashed edge), plus TradingView's two centre arrows, with the colours taken
 * from the live chart theme instead of a fixed green and red so all eighteen
 * themes and both modes read right.
 *
 * The label sits outside the box, on the side the move went: above a rise,
 * below a fall. Inside, it would cover the candles being measured. It flips
 * to the other side, then clamps, when the plot edge is in the way.
 */
export function paintQuickMeasure(
  ctx: CanvasRenderingContext2D,
  frame: QuickMeasureFrame,
  palette: QuickMeasurePalette,
): void {
  const { x1, y1, x2, y2, width, height, rising, lines } = frame
  const tint = rising ? palette.up : palette.down
  const left = Math.min(x1, x2)
  const top = Math.min(y1, y2)
  const boxW = Math.abs(x2 - x1)
  const boxH = Math.abs(y2 - y1)
  const midX = left + boxW / 2
  const midY = top + boxH / 2

  ctx.save()

  ctx.globalAlpha = 0.12
  ctx.fillStyle = tint
  ctx.fillRect(left, top, boxW, boxH)

  ctx.globalAlpha = 0.6
  ctx.strokeStyle = tint
  ctx.lineWidth = 1
  ctx.setLineDash([4, 4])
  ctx.strokeRect(left, top, boxW, boxH)
  ctx.setLineDash([])

  ctx.globalAlpha = 0.9
  arrow(ctx, midX, y1, midX, y2)
  arrow(ctx, x1, midY, x2, midY)

  ctx.globalAlpha = 1
  ctx.font = `${LABEL_FONT_PX}px ${palette.fontFamily}`
  const labelW =
    Math.max(ctx.measureText(lines[0]).width, ctx.measureText(lines[1]).width) +
    LABEL_PAD_X * 2
  const labelH = LABEL_LINE_PX * 2 + LABEL_PAD_Y * 2

  const above = top - LABEL_GAP - labelH
  const below = top + boxH + LABEL_GAP
  let labelY = rising ? above : below
  if (rising && labelY < 0) labelY = below
  if (!rising && labelY + labelH > height) labelY = above
  labelY = Math.min(Math.max(0, labelY), Math.max(0, height - labelH))
  const labelX = Math.min(
    Math.max(0, midX - labelW / 2),
    Math.max(0, width - labelW),
  )

  ctx.fillStyle = palette.labelBackground
  ctx.beginPath()
  ctx.roundRect(labelX, labelY, labelW, labelH, 4)
  ctx.fill()
  ctx.globalAlpha = 0.6
  ctx.strokeStyle = tint
  ctx.stroke()
  ctx.globalAlpha = 1

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const textX = labelX + labelW / 2
  const firstLineY = labelY + LABEL_PAD_Y + LABEL_LINE_PX / 2
  ctx.fillStyle = tint
  ctx.fillText(lines[0], textX, firstLineY)
  ctx.fillStyle = palette.labelText
  ctx.fillText(lines[1], textX, firstLineY + LABEL_LINE_PX)

  ctx.restore()
}
