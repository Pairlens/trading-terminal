// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A list that holds still while somebody reads it.
 *
 * New mints arrive on top every few seconds, and a row that moves down one
 * place under a resting pointer turns the coin being read, or the one about to
 * be bought, into another. So a held list keeps its coins and their order,
 * takes every new figure for them, and counts what is waiting outside.
 */
import { coinKey } from './coin-key'
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'

export function holdRows(
  /** The rows as they stood when the pointer came in. */
  held: ReadonlyArray<LaunchpadToken>,
  /** The rows as the feed has them now. */
  now: ReadonlyArray<LaunchpadToken>,
): { rows: Array<LaunchpadToken>; waiting: number } {
  const latest = new Map(now.map((token) => [coinKey(token), token]))
  const rows = held.map((token) => latest.get(coinKey(token)) ?? token)
  const here = new Set(held.map(coinKey))
  return {
    rows,
    waiting: now.reduce(
      (n, token) => n + (here.has(coinKey(token)) ? 0 : 1),
      0,
    ),
  }
}
