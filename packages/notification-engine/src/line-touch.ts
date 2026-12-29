// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Lines somebody drew ──────────────────────────────────────────────
//
// "Tell me when the price gets here", said with a line on a chart instead of
// a number. The step keeps the lines themselves, not only the name of the
// drawing: what watches the price has no chart open, and may be another
// device. Whoever changes the drawing writes the step again.

import type { NotificationEventPayload } from './types'

/** A straight line over time. Level when both prices are the same. */
export type WatchedLine = {
  /** Two moments (ms) and the price of the line at each. */
  points: [{ ts: number; price: number }, { ts: number; price: number }]
  /** Where the line starts and ends. Missing: it goes on that way. */
  from?: number
  until?: number
  /** What sets it apart from the others of the drawing: "0.618". */
  label?: string
}

export type LineTouchData = {
  drawingId: string
  /** What the drawing is: 'line', 'fibonacci', ... */
  drawing: string
  /** What somebody called it. */
  name?: string
  lines: Array<WatchedLine>
  /** Straight on a scale where every percent is as tall as the next. */
  isLog?: boolean
}

export type LineTouch = { line: WatchedLine; price: number }

const isPrice = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

const isMoment = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isLine = (value: unknown): value is WatchedLine => {
  const { points } = (value ?? {}) as Partial<WatchedLine>
  return (
    Array.isArray(points) &&
    points.length === 2 &&
    points.every((point) => isMoment(point?.ts) && isPrice(point?.price))
  )
}

/** The step's settings, or null when nothing in them can be reached. */
export function readLineTouch(
  data: Record<string, unknown>,
): LineTouchData | null {
  const lines = Array.isArray(data.lines) ? data.lines.filter(isLine) : []
  if (lines.length === 0) return null
  return {
    drawingId: String(data.drawingId ?? ''),
    drawing: String(data.drawing ?? 'line'),
    name: typeof data.name === 'string' && data.name ? data.name : undefined,
    lines,
    isLog: data.isLog === true,
  }
}

/** The price of a drawing that is one level line, or null. */
export function levelPriceOf({ lines }: LineTouchData): number | null {
  if (lines.length !== 1) return null
  const [a, b] = lines[0].points
  return a.price === b.price ? a.price : null
}

/** The price of a line at a moment, or null where there is no line. */
export function linePriceAt(
  { points: [a, b], from, until }: WatchedLine,
  at: number,
  isLog = false,
): number | null {
  if (from !== undefined && at < from) return null
  if (until !== undefined && at > until) return null
  if (a.price === b.price) return a.price
  if (a.ts === b.ts) return null
  const share = (at - a.ts) / (b.ts - a.ts)
  const price = isLog
    ? a.price * (b.price / a.price) ** share
    : a.price + (b.price - a.price) * share
  return isPrice(price) ? price : null
}

/**
 * The line the price came to between two moments, or null. It has to have been
 * off the line first: whoever puts an alert on the line the price is at right
 * now knows that already.
 *
 * Each price is held against the line of its own moment. A steep line runs into
 * a price that stands still.
 */
export function lineTouched(
  { lines, isLog }: LineTouchData,
  before: { price: number; at: number },
  now: { price: number; at: number },
): LineTouch | null {
  let nearest: LineTouch | null = null
  for (const line of lines) {
    const price = linePriceAt(line, now.at, isLog)
    if (price === null) continue
    // A line that has only just begun: held against where it begins.
    const was = linePriceAt(line, before.at, isLog) ?? price
    const sideBefore = Math.sign(before.price - was)
    if (sideBefore === 0 || Math.sign(now.price - price) === sideBefore) {
      continue
    }
    // More than one in a jump: the one the price is at now.
    if (
      !nearest ||
      Math.abs(price - now.price) < Math.abs(nearest.price - now.price)
    ) {
      nearest = { line, price }
    }
  }
  return nearest
}

/**
 * Which line a price has come to, or null. The price before it comes with the
 * event, and when that was: a line may have moved since.
 */
export function touchedBy(
  data: Record<string, unknown>,
  { price, prevPrice, timestamp, data: more }: NotificationEventPayload,
): LineTouch | null {
  const drawn = readLineTouch(data)
  if (!drawn || price === undefined || prevPrice === undefined) return null
  const { prevAt } = more
  return lineTouched(
    drawn,
    { price: prevPrice, at: typeof prevAt === 'number' ? prevAt : timestamp },
    { price, at: timestamp },
  )
}
