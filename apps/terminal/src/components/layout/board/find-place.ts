// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which place is under the pointer, and which one is next with the arrows.
 *
 * Always read from the board as it was when you picked the panel up. The board
 * opens a gap while you move, and reading that one would have the places jump
 * under your hand.
 */
import { COLUMN_GAP, NAME_HELD, NAME_PAD, RULE, placeNames } from './geometry'
import type { PlacedBoard, PlacedCell, Rect } from './geometry'
import type { DropTarget } from '@/lib/layout/moves'
import type { TerminalLayout } from '@/lib/layout/types'
import { isPlace } from '@/lib/layout/moves'

/** How much of a panel's edge means "beside it" rather than "on it". */
const EDGE = 0.25
/** The title row, a little generous, is where a name goes between others. */
const ROW = 30

export type Holding = {
  paneIds: ReadonlyArray<string>
  lead: string
  /** Where you took a name by, from its left end. */
  grip: number | null
  /** The left edge of what you hold when you picked it up. */
  from: number
}

export type FindPlaceInput = {
  layout: TerminalLayout
  board: PlacedBoard
  size: { w: number; h: number }
  letters: ReadonlyMap<string, number>
  hold: Holding
  /** Where it is about to go now, if it is a row. */
  current: DropTarget | null
}

export function findPlace(
  x: number,
  y: number,
  input: FindPlaceInput,
): DropTarget | null {
  const { layout, board, size, hold, current } = input
  // A little outside still counts as the edge. Further is "never mind".
  if (x < -40 || y < -60 || x > size.w + 40 || y > size.h + 40) return null

  // A row holds on to a name for a bit, so it does not fall out by accident.
  if (current?.zone === 'tab') {
    const row = board.cells.find((r) => r.cell.id === current.cellId)
    if (
      row &&
      x > row.x - 26 &&
      x < row.x + row.w + 26 &&
      y > (row.at ? row.y - 22 : -60) &&
      y < row.y + 46
    ) {
      return betweenNames(x, row, input)
    }
  }

  const column =
    board.columns.find((c) => x < c.x + c.w + COLUMN_GAP / 2) ??
    board.columns[board.columns.length - 1]
  if (!column) return null
  const cells = board.cells.filter((r) => r.column.id === column.column.id)
  const cell =
    cells.find((r) => y < r.y + r.h + RULE / 2) ?? cells[cells.length - 1]
  if (!cell) return null

  const at = (zone: DropTarget['zone']): DropTarget => ({
    zone,
    cellId: cell.cell.id,
    columnId: column.column.id,
  })
  const ok = (target: DropTarget) => isPlace(layout, hold.paneIds, target)

  if (cell.head !== 'none' && y < cell.y + ROW) {
    const target =
      hold.paneIds.length > 1 ? at('center') : betweenNames(x, cell, input)
    if (ok(target)) return target
  }

  const rx = (x - cell.x) / Math.max(1, cell.w)
  const ry = (y - cell.y) / Math.max(1, cell.h)

  // Out of its own group a tab is always a panel of its own: the nearest side
  // wins. To keep it as a tab, take it back to the row. A side column needs
  // the hand to have gone that way, or the first tab would always say so.
  const own = cell.cell.panes.some((pane) => hold.paneIds.includes(pane.id))
  if (own && hold.paneIds.length < cell.cell.panes.length) {
    const sides: Array<[DropTarget['zone'], number]> = [
      ['top', ry],
      ['bottom', 1 - ry],
      ['left', rx],
      ['right', 1 - rx],
    ]
    sides.sort((a, b) => a[1] - b[1])
    for (const [zone] of sides) {
      if (zone === 'left' && x > hold.from - 24) continue
      if (zone === 'right' && x < hold.from + 24) continue
      if (ok(at(zone))) return at(zone)
    }
    return null
  }

  const target = at(
    ry < EDGE
      ? 'top'
      : ry > 1 - EDGE
        ? 'bottom'
        : rx < EDGE
          ? 'left'
          : rx > 1 - EDGE
            ? 'right'
            : 'center',
  )
  if (ok(target)) return target
  // An empty square has no edges: anywhere on it fills it.
  const whole = at('center')
  return cell.cell.panes.every((pane) => pane.type === 'empty') && ok(whole)
    ? whole
    : null
}

/** Between which two names of this row it would sit. */
function betweenNames(
  x: number,
  row: PlacedCell,
  { hold, letters }: FindPlaceInput,
): DropTarget {
  const panes = row.cell.panes.filter((p) => !hold.paneIds.includes(p.id))
  const { names } = placeNames(
    {
      ...row.cell,
      panes,
      activeTabIndex: Math.min(row.cell.activeTabIndex, panes.length - 1),
    },
    row.w,
    letters,
  )
  const width = (letters.get(hold.lead) ?? 60) + NAME_PAD + NAME_HELD
  const left = x - (hold.grip ?? width / 2) - row.x
  let index = 0
  panes.forEach((pane, i) => {
    const name = names.get(pane.id)
    if (name && left > name.x + name.w / 2) index = i + 1
  })
  return {
    zone: 'tab',
    cellId: row.cell.id,
    columnId: row.column.id,
    index,
  }
}

/** Every place there is, for walking through them with the arrows. */
export function everyPlace(
  layout: TerminalLayout,
  hold: Holding,
): Array<DropTarget> {
  const places: Array<DropTarget> = []
  const add = (target: DropTarget) => {
    if (isPlace(layout, hold.paneIds, target)) places.push(target)
  }
  for (const column of layout.columns) {
    const sides = new Set<string>()
    for (const cell of column.cells) {
      const at = { cellId: cell.id, columnId: column.id }
      const own = cell.panes.some((pane) => pane.id === hold.lead)
      if (own && cell.panes.length > 1 && hold.paneIds.length === 1) {
        cell.panes.forEach((_, index) => add({ ...at, zone: 'tab', index }))
      }
      for (const zone of ['top', 'center', 'bottom'] as const) {
        add({ ...at, zone })
      }
      // One new column on each side, however many cells the column has.
      for (const zone of ['left', 'right'] as const) {
        if (sides.has(zone)) continue
        const before = places.length
        add({ ...at, zone })
        if (places.length > before) sides.add(zone)
      }
    }
  }
  return places
}

/** The closest place in the direction of an arrow. */
export function nextPlace(
  from: Rect,
  places: ReadonlyArray<{ target: DropTarget; box: Rect }>,
  direction: { x: number; y: number },
): DropTarget | null {
  const x = from.x + from.w / 2
  const y = from.y + from.h / 2
  let best: DropTarget | null = null
  let least = Infinity
  for (const { target, box } of places) {
    const dx = box.x + box.w / 2 - x
    const dy = box.y + box.h / 2 - y
    const forward = dx * direction.x + dy * direction.y
    const aside = Math.abs(dx * direction.y) + Math.abs(dy * direction.x)
    if (forward > 6 && forward + aside * 2 < least) {
      least = forward + aside * 2
      best = target
    }
  }
  return best
}
