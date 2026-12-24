// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How wide the price axis is.
 *
 * The desktop gives it 74px whatever it says. On a phone that is a fifth of
 * the chart, so it gets what its longest label needs: 34¢ takes little, and a
 * price of eleven digits is never cut in half.
 */

/** One character of the axis: 10px of the mono face. */
const CHAR = 6
/** The air left and right of the label, inside its tag. */
const AIR = 12
const LEAST = 48
const MOST = 88

export function axisRoom(label: string): number {
  return Math.min(MOST, Math.max(LEAST, label.length * CHAR + AIR))
}
