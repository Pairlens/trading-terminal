// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Where a new step goes on the canvas, and which steps never run. */

export type Spot = { x: number; y: number }
export type Box = Spot & { id: string; width: number; height: number }

/** Every step is this wide; how tall it is depends on what it holds. */
export const STEP_WIDTH = 232
/** What a step is taken to be until the canvas has measured it. */
export const STEP_HEIGHT = 178
const HEIGHTS: Partial<Record<string, number>> = {
  trigger: 75,
  wait: 137,
  split: 137,
  condition: 157,
  'market-order': 144,
  'limit-order': 246,
  'take-profit': 196,
  'stop-loss': 196,
  'price-alert': 178,
  'line-touch': 152,
  'percent-move': 228,
  'order-executed': 152,
  'signal-generated': 152,
  'indicator-alert': 204,
  'candle-close': 120,
  'price-condition': 178,
  'percent-change': 182,
  'time-window': 152,
  'local-toast': 91,
  'os-notification': 91,
  webhook: 172,
  telegram: 115,
}
/** How tall a step comes out, for a layout made before it is on a canvas. */
export const stepHeight = (type: string) => HEIGHTS[type] ?? STEP_HEIGHT
/** Between two steps side by side, and between one row and the next. */
export const STEP_GAP = 32
export const ROW_GAP = 66
/** The canvas snaps to half its dots. */
export const GRID = 11

const PITCH = STEP_WIDTH + STEP_GAP
const snap = (value: number) => Math.round(value / GRID) * GRID
const near = (a: number, b: number) => Math.abs(a - b) <= GRID * 2

function clear(spot: Spot, height: number, others: Array<Box>): boolean {
  return others.every(
    (box) =>
      spot.x + STEP_WIDTH + STEP_GAP / 2 <= box.x ||
      box.x + box.width + STEP_GAP / 2 <= spot.x ||
      spot.y + height + STEP_GAP / 2 <= box.y ||
      box.y + box.height + STEP_GAP / 2 <= spot.y,
  )
}

/** The middle first, then one to the right, one to the left, and so on. */
function* sideways(x: number): Generator<number> {
  yield x
  for (let step = 1; step < 40; step += 1) {
    yield x + step * PITCH
    yield x - step * PITCH
  }
}

/**
 * A place for a new step under `source`.
 *
 * When what already hangs there stands in an even row, the row moves up to
 * make room and stays centred: `moved` says where each of them goes. A row
 * somebody arranged by hand is left alone, and the new step takes the nearest
 * free place beside it.
 */
export function placeBelow({
  source,
  children,
  others,
  height = STEP_HEIGHT,
}: {
  source: Box
  /** What `source` already leads to. */
  children: Array<Box>
  /** Everything else on the canvas. */
  others: Array<Box>
  height?: number
}): { spot: Spot; moved: Map<string, Spot> } {
  const middle = source.x + (source.width - STEP_WIDTH) / 2
  const y = snap(source.y + source.height + ROW_GAP)
  const row = [...children].sort((a, b) => a.x - b.x)

  if (row.length > 0) {
    const pitch = row.length > 1 ? row[1].x - row[0].x : 0
    const even =
      row.every((box) => near(box.y, row[0].y)) &&
      row.every((box, at) => near(box.x, row[0].x + at * pitch)) &&
      near((row[0].x + row[row.length - 1].x) / 2, middle)
    const at = (index: number) =>
      Math.round(middle + (index - row.length / 2) * PITCH)
    const rest = [...others, source]
    const fits = row.every((box, index) =>
      clear({ x: at(index), y: box.y }, box.height, rest),
    )
    const spot = { x: at(row.length), y: row[0].y }
    if (even && fits && clear(spot, height, rest))
      return {
        spot,
        moved: new Map(
          row.map((box, index) => [box.id, { x: at(index), y: box.y }]),
        ),
      }
  }

  const all = [...others, ...children, source]
  const level = row.length > 0 ? row[0].y : y
  for (const x of sideways(row.length > 0 ? row[row.length - 1].x : middle)) {
    const spot = { x: Math.round(x), y: level }
    if (clear(spot, height, all)) return { spot, moved: new Map() }
  }
  return { spot: { x: Math.round(middle), y: level }, moved: new Map() }
}

/** The steps nothing leads to from where the flow starts. */
export function unreachable(
  steps: Array<{ id: string }>,
  edges: Array<{ source: string; target: string }>,
  roots: Array<string>,
): Set<string> {
  // A flow with nothing to start it is a different problem: greying out all
  // of it would hide what is wrong.
  if (roots.length === 0) return new Set()
  const reached = new Set(roots)
  for (const id of reached)
    for (const edge of edges) if (edge.source === id) reached.add(edge.target)
  return new Set(steps.map((step) => step.id).filter((id) => !reached.has(id)))
}
