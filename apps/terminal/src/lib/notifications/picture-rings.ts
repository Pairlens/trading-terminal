// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * When the two alerts of the first shelf rang on the candles of the pictures.
 *
 * Written down, because the engine that answers this only knows its steps once
 * the plugins have started, and the shelf is on screen before that. The test
 * next to this plays both alerts through the engine and compares.
 */

/** One past the last candle the two cards show. */
export const ALERTS_UNTIL = 350

/** "BTC rises above 48,000": the level, and the candles it rang in. */
export const LEVEL_PICTURE = { price: 48_000, rings: [301, 302, 303, 336] }

/**
 * "BTC moves 5% in 24 hours", as a new alert starts out: the candle each move
 * is measured from, and the one it rang in.
 */
export const MOVE_PICTURE = {
  percent: 5,
  moves: [
    { from: 186, ring: 210 },
    { from: 276, ring: 300 },
    { from: 318, ring: 342 },
  ],
}
