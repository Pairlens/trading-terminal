// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The numbers behind one bar in the settings block: how far it goes, what a
 * step is, and where a value lands when it is dragged, nudged or typed.
 */
import type { IndicatorParamSpec } from '../indicator-params'

export type Range = {
  min: number
  max: number
  step: number
  /**
   * What the full width of the bar stands for. Not the limit: a period may go
   * to 500, and a bar that spans all of it cannot tell 20 from 21. Dragging
   * past the end keeps going until the limit.
   */
  reach: number
}

export function rangeOf(spec: IndicatorParamSpec, start: number): Range {
  const step =
    spec.step ??
    (spec.type === 'int' ? 1 : Math.abs(start) >= 1 || start === 0 ? 0.1 : 0.01)
  const min = spec.min ?? Math.min(0, start)
  const max = spec.max ?? Math.max(1000, start * 100)
  const wide = Math.max(spec.type === 'int' ? 20 : min + step * 20, start * 4)
  return { min, max, step, reach: Math.min(max, wide) }
}

/** The nearest value the indicator accepts. */
export function settle(value: number, { min, max, step }: Range): number {
  const held = Math.min(max, Math.max(min, value))
  // Counted from zero, not from the minimum: a period that starts at 1 and
  // moves by 5 should land on 5 and 10.
  const stepped = Math.round(held / step) * step
  return Number(Math.min(max, Math.max(min, stepped)).toFixed(4))
}

/** How full the bar is, in percent. Never empty, so there is an edge to grab. */
export function fillOf(value: number, { min, reach }: Range): number {
  if (reach <= min) return 100
  return Math.min(100, Math.max(2, ((value - min) / (reach - min)) * 100))
}

/** The value under a pointer at `share` of the bar's width. */
export function valueAt(share: number, range: Range): number {
  return settle(range.min + share * (range.reach - range.min), range)
}
