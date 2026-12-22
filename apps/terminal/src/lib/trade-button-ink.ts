// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Label colour for a button filled with `--up` or `--down`.
 *
 * Every theme repaints those two, so the ink is derived from the fill. On a
 * mid or bright fill it is the fill itself taken most of the way to black.
 * Below 46% lightness the label turns white instead: Zen Trading and Infrared
 * buy in near-black in light mode, where dark ink vanishes, and High Contrast
 * uses a green and a red too deep for it.
 *
 * The switch is the `* 1000`: it pushes the clamp hard against one end or the
 * other, so there is no in-between grey.
 */
export function tradeButtonInk(token: '--up' | '--down'): string {
  const lightness = 'clamp(l * 0.2, (0.46 - l) * 1000, 0.97)'
  const chroma = 'clamp(0, (l - 0.46) * 1000, c * 0.2)'
  return `oklch(from var(${token}) ${lightness} ${chroma} h)`
}
