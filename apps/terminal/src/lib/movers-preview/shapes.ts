// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The two drawings of a preview card, as numbers: a line against where it
 * started, and bars that lean left or right of nothing.
 */

export const LINE_WIDTH = 312
const PAD = 5

export type LineOptions = {
  height: number
  /** What it is measured against. The first value unless said. */
  base?: number
  /** A fixed scale, for what runs from 0 to 100. */
  low?: number
  high?: number
  /**
   * The scale never closes in further than this share of the price, so that a
   * day of nothing does not look like a mountain.
   */
  room?: number
  /** It stays where it is until it changes. Odds and floors do. */
  step?: boolean
}

export type LineShape = {
  line: string
  area: string
  /** Where the base and the last value are, from the top. */
  baseY: number
  endY: number
  rising: boolean
}

const at = (value: number) => value.toFixed(1)

export function lineShape(
  values: ReadonlyArray<number>,
  { height, base = values[0], low, high, room = 0.02, step }: LineOptions,
): LineShape {
  let bottom = low ?? Math.min(base, ...values)
  let top = high ?? Math.max(base, ...values)
  if (low === undefined || high === undefined) {
    const middle = (bottom + top) / 2
    const half = Math.max(top - bottom, Math.abs(middle) * room) / 2 || 1
    bottom = middle - half
    top = middle + half
  }
  const y = (value: number) =>
    PAD + ((top - value) / (top - bottom)) * (height - PAD * 2)
  const x = (i: number) => (i / (values.length - 1)) * LINE_WIDTH
  const line = values
    .map((value, i) => {
      if (i === 0) return `M0 ${at(y(value))}`
      return step
        ? `H${at(x(i))}V${at(y(value))}`
        : `L${at(x(i))} ${at(y(value))}`
    })
    .join('')
  const baseY = y(base)
  const last = values[values.length - 1]
  return {
    line,
    area: `${line}L${LINE_WIDTH} ${at(baseY)}L0 ${at(baseY)}z`,
    baseY,
    endY: y(last),
    rising: last >= base,
  }
}

export type LeaningBar = { left: number; width: number }

/** Room for the shorter side, so its bar can still be told from the middle. */
const SIDE = 12
const THINNEST = 1.5

/**
 * Where nothing is, and the bar of each value from there, in per cent of the
 * width. All of them up, and nothing is at the left edge.
 */
export function leaningBars(values: ReadonlyArray<number>): {
  zero: number
  bars: Array<LeaningBar>
} {
  const most = Math.max(0, ...values)
  const least = Math.max(0, ...values.map((value) => -value))
  const zero =
    least === 0
      ? 0
      : most === 0
        ? 100
        : Math.min(100 - SIDE, Math.max(SIDE, (least / (least + most)) * 100))
  return {
    zero,
    bars: values.map((value) => {
      const side = value < 0 ? zero : 100 - zero
      const end = value < 0 ? least : most
      const width = Math.min(
        side || 100,
        Math.max(THINNEST, end > 0 ? (Math.abs(value) / end) * side : 0),
      )
      return { left: value < 0 ? zero - width : zero, width }
    }),
  }
}
