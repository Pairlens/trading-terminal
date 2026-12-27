// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Whether several coins are several bets.
 *
 * Correlation of daily moves, pair by pair, and one number for all of them:
 * how many independent bets the lot is worth. Eight coins that always move
 * together are one bet, eight that ignore each other are eight.
 */

export type DayClose = { ts: number; close: number }

/** Fewer days than this in common is not enough to say anything. */
export const MIN_COMMON_DAYS = 10

const DAY_MS = 86_400_000

/** Daily moves by day, as logs so that halving and doubling weigh the same. */
export function dailyMoves(
  closes: ReadonlyArray<DayClose>,
): Map<number, number> {
  const moves = new Map<number, number>()
  const sorted = [...closes].sort((a, b) => a.ts - b.ts)
  for (let i = 1; i < sorted.length; i++) {
    const before = sorted[i - 1]
    const after = sorted[i]
    if (!(before.close > 0) || !(after.close > 0)) continue
    // By the middle of the day: exchanges open theirs up to 8 hours apart.
    moves.set(
      Math.floor(after.ts / DAY_MS + 0.5),
      Math.log(after.close / before.close),
    )
  }
  return moves
}

/** -1 to 1, or null when they share too few days or one of them never moved. */
export function correlate(
  a: ReadonlyMap<number, number>,
  b: ReadonlyMap<number, number>,
): number | null {
  const days = [...a.keys()].filter((day) => b.has(day))
  if (days.length < MIN_COMMON_DAYS) return null
  const mean = (moves: ReadonlyMap<number, number>) =>
    days.reduce((sum, day) => sum + (moves.get(day) ?? 0), 0) / days.length
  const meanA = mean(a)
  const meanB = mean(b)
  let both = 0
  let onlyA = 0
  let onlyB = 0
  for (const day of days) {
    const fromA = (a.get(day) ?? 0) - meanA
    const fromB = (b.get(day) ?? 0) - meanB
    both += fromA * fromB
    onlyA += fromA * fromA
    onlyB += fromB * fromB
  }
  if (onlyA === 0 || onlyB === 0) return null
  return both / Math.sqrt(onlyA * onlyB)
}

export function correlationMatrix(
  series: ReadonlyArray<ReadonlyMap<number, number>>,
): Array<Array<number | null>> {
  return series.map((a, i) =>
    series.map((b, j) => (i === j ? 1 : correlate(a, b))),
  )
}

/**
 * How many independent bets these are: N squared over the sum of every squared
 * correlation. Pairs nobody can say anything about count as unrelated.
 */
export function independentBets(
  matrix: ReadonlyArray<ReadonlyArray<number | null>>,
  included: ReadonlyArray<number>,
): number {
  if (included.length === 0) return 0
  let shared = 0
  for (const i of included) {
    for (const j of included) {
      const value = i === j ? 1 : (matrix[i][j] ?? 0)
      shared += value * value
    }
  }
  return (included.length * included.length) / shared
}

/** On how many of the days they share did both go the same way. */
export function sameWay(
  a: ReadonlyMap<number, number>,
  b: ReadonlyMap<number, number>,
): { days: number; of: number } {
  let days = 0
  let of = 0
  for (const [day, move] of a) {
    const other = b.get(day)
    if (other === undefined) continue
    of++
    if (move > 0 === other > 0) days++
  }
  return { days, of }
}
