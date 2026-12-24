// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How long a bar a day's move gets in a list.
 *
 * Measured against the list itself, because 3% is a wild day for a stock and a
 * quiet one for a memecoin. Against its ordinary mover rather than its largest:
 * a chain's list always has a few coins up 400%, and next to them every other
 * bar would be a sliver. Past the scale a bar is simply full.
 */

/** Under this a calm list stays calm, instead of filling its bars with 0.4%. */
const QUIETEST = 2
/** How many ordinary moves fill a bar. */
const FULL = 2.5

export function swingScale(changes: Array<number | null | undefined>): number {
  const sizes = changes
    .filter((c): c is number => c != null && Number.isFinite(c))
    .map(Math.abs)
    .sort((a, b) => a - b)
  const ordinary = sizes[Math.floor(sizes.length / 2)] ?? 0
  return Math.max(QUIETEST, ordinary * FULL)
}

/** The bar's width in percent. A move of nothing still leaves a mark. */
export function swingWidth(change: number, scale: number): number {
  return Math.min(100, Math.max(3, (Math.abs(change) / scale) * 100))
}
