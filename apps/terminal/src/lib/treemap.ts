// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Rectangles whose areas are the values, as close to square as they can be.
 *
 * The squarified layout of Bruls, Huizing and van Wijk: fill the shorter side
 * of what is left with a row, and stop adding to the row the moment the next
 * tile would make it worse. Boxes that are nearly square are what makes areas
 * comparable by eye, and what leaves room for a name in the small ones.
 */

export type TreemapRect = {
  x: number
  y: number
  width: number
  height: number
}

/** The largest ratio between the sides of any tile in a row this long. */
function worstRatio(row: Array<number>, side: number): number {
  const sum = row.reduce((total, area) => total + area, 0)
  const square = side * side
  return Math.max(
    ...row.map((area) =>
      Math.max((square * area) / (sum * sum), (sum * sum) / (square * area)),
    ),
  )
}

/**
 * One rectangle per value, in the order given. Pass the values largest first:
 * the layout keeps the order, and the big ones belong at the top left.
 * Values that are not above zero get an empty rectangle.
 */
export function treemap(
  values: ReadonlyArray<number>,
  width: number,
  height: number,
): Array<TreemapRect> {
  const total = values.reduce((sum, value) => sum + Math.max(value, 0), 0)
  const empty = { x: 0, y: 0, width: 0, height: 0 }
  const rects = values.map((): TreemapRect => ({ ...empty }))
  if (total <= 0 || width <= 0 || height <= 0) return rects

  const queue = values.flatMap((value, index) =>
    value > 0 ? [{ index, area: (value / total) * width * height }] : [],
  )
  let left = { x: 0, y: 0, width, height }

  while (queue.length > 0) {
    const side = Math.min(left.width, left.height)
    const row = [queue.shift()!]
    while (queue.length > 0) {
      const areas = row.map((tile) => tile.area)
      if (
        worstRatio([...areas, queue[0].area], side) > worstRatio(areas, side)
      ) {
        break
      }
      row.push(queue.shift()!)
    }

    // The row lies along the shorter side; its thickness is what it takes off
    // the longer one.
    const depth = row.reduce((sum, tile) => sum + tile.area, 0) / side
    const beside = left.width >= left.height
    let along = 0
    for (const { index, area } of row) {
      const length = area / depth
      rects[index] = beside
        ? { x: left.x, y: left.y + along, width: depth, height: length }
        : { x: left.x + along, y: left.y, width: length, height: depth }
      along += length
    }
    left = beside
      ? { ...left, x: left.x + depth, width: left.width - depth }
      : { ...left, y: left.y + depth, height: left.height - depth }
  }
  return rects
}
