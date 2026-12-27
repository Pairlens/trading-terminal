// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where each alert hangs on the panel: at its distance from the price, pushed
 * away from its neighbours only as far as it takes to read both.
 */

export type LadderRung = { id: string; price: number }

/** A row, and half of the block that holds the price now. */
export const RUNG_HEIGHT = 34
export const NOW_REACH = 36

export function placeRungs(
  rungs: ReadonlyArray<LadderRung>,
  price: number,
  height: number,
): Map<string, number> {
  const middle = height / 2
  const reach = Math.max(1, middle - RUNG_HEIGHT / 2)
  const farthest = Math.max(
    0.02,
    ...rungs.map((rung) => Math.abs(rung.price / price - 1)),
  )
  const at = (rung: LadderRung) =>
    middle - ((rung.price / price - 1) / farthest) * reach
  const placed = new Map<string, number>()

  let edge = middle - NOW_REACH
  for (const rung of rungs
    .filter((one) => one.price >= price)
    .sort((a, b) => a.price - b.price)) {
    const y = Math.min(at(rung), edge)
    placed.set(rung.id, y)
    edge = y - RUNG_HEIGHT
  }
  edge = middle + NOW_REACH
  for (const rung of rungs
    .filter((one) => one.price < price)
    .sort((a, b) => b.price - a.price)) {
    const y = Math.max(at(rung), edge)
    placed.set(rung.id, y)
    edge = y + RUNG_HEIGHT
  }
  return placed
}

/** How tall the ladder has to be for all of them to be readable. */
export function ladderHeight(
  rungs: ReadonlyArray<LadderRung>,
  price: number,
): number {
  const above = rungs.filter((rung) => rung.price >= price).length
  const most = Math.max(above, rungs.length - above)
  return 2 * (NOW_REACH + most * RUNG_HEIGHT)
}
