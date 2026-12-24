// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where the draggable price of an order may sit.
 *
 * A ticket with a price of its own leaves a strip of the chart in view, and
 * the chart walks up behind it until the last price is in the middle of the
 * strip. The plot itself is still as tall as it was, so most of it is behind
 * the price on top or the sheet below. The line follows one rule for what is
 * painted and for what a drag may reach:
 *
 *   - a price off the plot entirely, or one that cannot be mapped, is hidden;
 *   - a price on the plot but out of the strip is PINNED to the strip's edge
 *     and says which way it really is, so there is always something to grab;
 *   - any other price is drawn where it is.
 *
 * The range stops `LIMIT_GRAB_HALF` short of the strip's edges because the
 * grab area is centred on the line: on the edge itself, half of a 44px target
 * would be under the sheet.
 */

/** Half the grab area, in px. The price tag fits inside it. */
export const LIMIT_GRAB_HALF = 22

/**
 * How far past the edge a price may map and still count as on it, in px. A
 * drag that ends exactly there writes a ROUNDED price, which maps a fraction
 * of a pixel further out.
 */
const PIN_EPSILON_PX = 1

/** The part of the plot on screen, in the plot's own pixels. */
export type ChartStrip = { top: number; bottom: number }

/** Nothing covers the chart. */
export const WHOLE_PLOT: ChartStrip = { top: 0, bottom: Infinity }

export type LimitRange = { from: number; to: number }

/** The y a line may be drawn at or dragged to. */
export function limitRange(plotHeight: number, strip: ChartStrip): LimitRange {
  const from = strip.top > 0 ? strip.top + LIMIT_GRAB_HALF : 0
  const to = Number.isFinite(strip.bottom)
    ? Math.min(plotHeight, strip.bottom - LIMIT_GRAB_HALF)
    : plotHeight
  const low = Math.min(Math.max(0, from), plotHeight)
  return { from: low, to: Math.max(low, to) }
}

export type LimitLinePlacement = {
  /** y within the plot to draw at. Meaningless when `visible` is false. */
  y: number
  /** Which way the price really is, when this y is only the strip's edge. */
  pinned: 'above' | 'below' | null
  /** False when the price is not on the plot at all. */
  visible: boolean
}

/** Resolve a price's plot y into a drawable placement. */
export function placeLimitLine(
  y: number | null,
  plotHeight: number,
  strip: ChartStrip,
): LimitLinePlacement {
  if (y == null || !Number.isFinite(y) || y < 0 || y > plotHeight) {
    return { y: 0, pinned: null, visible: false }
  }
  const { from, to } = limitRange(plotHeight, strip)
  if (y < from) {
    return {
      y: from,
      pinned: from - y > PIN_EPSILON_PX ? 'above' : null,
      visible: true,
    }
  }
  if (y > to) {
    return {
      y: to,
      pinned: y - to > PIN_EPSILON_PX ? 'below' : null,
      visible: true,
    }
  }
  return { y, pinned: null, visible: true }
}

/** Clamp a dragged y to the same range. */
export function clampLimitDragY(
  y: number,
  plotHeight: number,
  strip: ChartStrip,
): number {
  const { from, to } = limitRange(plotHeight, strip)
  return Math.min(Math.max(y, from), to)
}

/**
 * How far the chart moves so a price ends up in the middle of the strip,
 * without ever uncovering the end of it.
 *
 * @param priceY      where the price is in the plot, or null when unknown
 * @param plotTop     the plot's top edge, from the top of the phone
 * @param plotHeight  the price-mapped part of it
 * @param from, to    the strip's edges, from the top of the phone
 */
export function stripShift(
  priceY: number | null,
  plotTop: number,
  plotHeight: number,
  from: number,
  to: number,
): number {
  const highest = from - plotTop
  const lowest = to - plotTop - plotHeight
  const wanted =
    (from + to) / 2 - plotTop - (priceY ?? Math.max(0, plotHeight / 2))
  return Math.round(Math.min(highest, Math.max(lowest, wanted)))
}
