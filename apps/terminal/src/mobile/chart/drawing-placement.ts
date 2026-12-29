// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The cross that a finger moves over the chart: where it stands, for a point
 * of a drawing and for reading a bar.
 *
 * Whoever draws with a mouse points at a candle. A hand covers it, so the
 * cross floats above the fingertip, and it stays inside the part of the chart
 * where a point can go. What a point becomes is the chart's own business: it
 * makes the drawing, on the computer and here.
 */

/**
 * How far above the fingertip the reticle floats, in px.
 *
 * A reticle under the finger is a reticle nobody can see. 48 clears an adult
 * fingertip with room for the readout chip beneath the crosshair.
 */
export const RETICLE_FINGER_OFFSET_Y = 48

/** The chart's pixel box, and the two gutters the plot does not occupy. */
export type PlacementFrame = {
  width: number
  height: number
  /** Right gutter — the price scale. */
  priceAxisWidth: number
  /** Bottom gutter — the time axis. */
  timeAxisHeight: number
}

export type ReticlePoint = { x: number; y: number }

/**
 * Keep the reticle inside the plot.
 *
 * The axes are not placeable space: the engine clamps an x past the plot width
 * to the last bar, so a reticle allowed into the price gutter would report one
 * price and commit another. Clamping here means the readout never lies.
 */
export function clampToPlot(
  point: ReticlePoint,
  frame: PlacementFrame,
): ReticlePoint {
  const maxX = Math.max(0, frame.width - frame.priceAxisWidth - 1)
  const maxY = Math.max(0, frame.height - frame.timeAxisHeight - 1)
  return {
    x: Math.min(Math.max(point.x, 0), maxX),
    y: Math.min(Math.max(point.y, 0), maxY),
  }
}

/** Where the reticle parks when a tool is armed: the middle of the plot. */
export function centreOfPlot(frame: PlacementFrame): ReticlePoint {
  return clampToPlot(
    {
      x: (frame.width - frame.priceAxisWidth) / 2,
      y: (frame.height - frame.timeAxisHeight) / 2,
    },
    frame,
  )
}

/**
 * The reticle position for a touch at `touch`, floated above the fingertip and
 * clamped into the plot.
 */
export function reticleForTouch(
  touch: ReticlePoint,
  frame: PlacementFrame,
): ReticlePoint {
  return clampToPlot(
    { x: touch.x, y: touch.y - RETICLE_FINGER_OFFSET_Y },
    frame,
  )
}
