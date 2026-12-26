// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** How one coin of the market heatmap is drawn: its colour and its words. */

/** A day's move that gets the full colour, in percent. */
export const COIN_MOVE_FULL_PCT = 10

/**
 * How much of the money colour a tile takes, 0 to 100.
 *
 * Compressive rather than linear: most coins on a normal day sit inside a
 * couple of percent, and a straight ramp paints all of them the same grey.
 */
export function coinHeat(changePct: number): number {
  const move = Math.abs(changePct)
  if (!Number.isFinite(move) || move < 0.05) return 0
  return 100 * Math.min(1, move / COIN_MOVE_FULL_PCT) ** 0.45
}

/** What fits in a coin's tile, and how big: everything in px, 0 for left out. */
export type CoinTileFit = {
  padding: number
  logo: number
  symbol: number
  move: number
}

/** The symbol's line with the space over it, for a font size of 1. */
const LINE = 1.2
/** Least air between the symbol and the move, in px. */
const AIR = 4

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value))

/**
 * The symbol leads, the logo joins it when there is room for both, and the
 * move closes the tile. A tile too small for a word keeps the logo alone.
 */
export function coinTileFit(
  symbol: string,
  width: number,
  height: number,
): CoinTileFit {
  const side = Math.min(width, height)
  const big = side > 150
  const padding = big ? 18 : 9
  if (width <= 42 || height <= 34) {
    return {
      padding: 0,
      logo: side > 14 ? clamp(side - 6, 12, 26) : 0,
      symbol: 0,
      move: 0,
    }
  }
  const size = clamp(
    Math.min((width - padding * 2) / (symbol.length * 0.66 + 0.2), side * 0.34),
    12,
    150,
  )
  const move = height > 54 ? clamp(size * 0.52, 12, 60) : 0
  // The logo takes what the two lines leave, so the move is never pushed out
  // of the bottom of the tile.
  const left = height - padding * 2 - size * LINE - move - AIR
  const logo = side > 74 ? Math.min(64, side * 0.3, left) : 0
  return { padding, logo: logo >= 14 ? logo : 0, symbol: size, move }
}
