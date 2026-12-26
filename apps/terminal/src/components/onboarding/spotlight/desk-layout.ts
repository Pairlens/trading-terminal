// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The rules of the small desk in the tour: where its panels are, and what
 * changes when one is let go somewhere. The drop places are those of a real
 * workspace: on top of a panel, above or below it, or a column of its own.
 *
 * Pure numbers. `desk-game.tsx` is the hand and the picture.
 */
export type Panel =
  'chart' | 'book' | 'trade' | 'watch' | 'positions' | 'news' | 'depth' | 'fear'

type Cell = {
  id: string
  height: number
  /** The one on top of the stack. */
  front: number
  panels: Array<Panel>
}
type Column = { id: string; width: number; cells: Array<Cell> }
export type Desk = Array<Column>

export type Zone = 'center' | 'top' | 'bottom' | 'left' | 'right'
export type Target = { zone: Zone; cell: string; column: string }
export type Box = { x: number; y: number; width: number; height: number }
export type Seat = Box & { cell: Cell; column: Column }

/** The room the panels share, in the pixels of the drawing. */
export const ROOM: Box = { x: 14, y: 14, width: 772, height: 546 }
const GAP = 8
/** How far outside the room a panel can be and still find a place in it. */
const REACH = { x: 44, y: 44, below: 6 }

export const FIRST_DESK: Desk = [
  {
    id: 'left',
    width: 57,
    cells: [
      { id: 'a', height: 68, front: 0, panels: ['chart'] },
      { id: 'b', height: 32, front: 0, panels: ['positions'] },
    ],
  },
  {
    id: 'middle',
    width: 20,
    cells: [{ id: 'c', height: 100, front: 0, panels: ['book'] }],
  },
  {
    id: 'right',
    width: 23,
    cells: [
      { id: 'd', height: 58, front: 0, panels: ['trade'] },
      { id: 'e', height: 42, front: 0, panels: ['watch'] },
    ],
  },
]
/** What waits in the row under the desk. */
export const SPARE: ReadonlyArray<Panel> = ['news', 'depth', 'fear']

const spread = <TItem>(
  items: Array<TItem>,
  read: (item: TItem) => number,
  write: (item: TItem, value: number) => TItem,
): Array<TItem> => {
  const total = items.reduce((sum, item) => sum + read(item), 0)
  return items.map((item) => write(item, (read(item) / total) * 100))
}
const spreadCells = (cells: Array<Cell>) =>
  spread(
    cells,
    (cell) => cell.height,
    (cell, height) => ({ ...cell, height }),
  )
const spreadColumns = (desk: Desk) =>
  spread(
    desk,
    (column) => column.width,
    (column, width) => ({ ...column, width }),
  )

export const isOn = (desk: Desk, panel: Panel): boolean =>
  desk.some((column) => column.cells.some((c) => c.panels.includes(panel)))

/** The desk without a panel. What is left takes the room. */
export function take(desk: Desk, panel: Panel): Desk {
  const left = desk
    .map((column) => ({
      ...column,
      cells: spreadCells(
        column.cells
          .map((cell) => {
            const panels = cell.panels.filter((other) => other !== panel)
            return {
              ...cell,
              panels,
              front: Math.max(0, Math.min(cell.front, panels.length - 1)),
            }
          })
          .filter((cell) => cell.panels.length > 0),
      ),
    }))
    .filter((column) => column.cells.length > 0)
  return left.length > 0 ? spreadColumns(left) : left
}

/** The desk with a panel let go on a target. `id` names what is new. */
export function put(
  desk: Desk,
  panel: Panel,
  { zone, cell: cellId, column: columnId }: Target,
  id: string,
): Desk {
  const rest = take(desk, panel)
  const own: Cell = { id: `${id}c`, height: 100, front: 0, panels: [panel] }
  if (rest.length === 0) return [{ id, width: 100, cells: [own] }]

  if (zone === 'left' || zone === 'right') {
    const at = rest.findIndex((column) => column.id === columnId)
    const next = [...rest]
    next.splice(zone === 'left' ? Math.max(0, at) : at + 1, 0, {
      id,
      width: 28,
      cells: [own],
    })
    return spreadColumns(next)
  }

  return rest.map((column) => {
    const at = column.cells.findIndex((cell) => cell.id === cellId)
    if (at < 0) return column
    const cells = [...column.cells]
    const cell = cells[at]
    if (zone === 'center') {
      const panels = [...cell.panels, panel]
      cells[at] = { ...cell, panels, front: panels.length - 1 }
    } else {
      const height = cell.height / 2
      cells[at] = { ...cell, height }
      cells.splice(zone === 'top' ? at : at + 1, 0, { ...own, height })
    }
    return { ...column, cells }
  })
}

/** Bring a panel of a stack to the front. */
export function showPanel(desk: Desk, panel: Panel): Desk {
  return desk.map((column) => ({
    ...column,
    cells: column.cells.map((cell) => {
      const at = cell.panels.indexOf(panel)
      return at < 0 ? cell : { ...cell, front: at }
    }),
  }))
}

/** Where every cell sits. */
export function seats(desk: Desk): Array<Seat> {
  const out: Array<Seat> = []
  const roomX = ROOM.width - GAP * (desk.length - 1)
  let x = ROOM.x
  for (const column of desk) {
    const width = (roomX * column.width) / 100
    const roomY = ROOM.height - GAP * (column.cells.length - 1)
    let y = ROOM.y
    for (const cell of column.cells) {
      const height = (roomY * cell.height) / 100
      out.push({ x, y, width, height, cell, column })
      y += height + GAP
    }
    x += width + GAP
  }
  return out
}

/** What a panel held at a point would do, or null when it is off the desk. */
export function targetAt(desk: Desk, x: number, y: number): Target | null {
  if (
    x < ROOM.x - REACH.x ||
    x > ROOM.x + ROOM.width + REACH.x ||
    y < ROOM.y - REACH.y ||
    y > ROOM.y + ROOM.height + REACH.below
  ) {
    return null
  }
  let near: Seat | null = null
  let least = Infinity
  for (const seat of seats(desk)) {
    const dx = Math.max(seat.x - x, 0, x - seat.x - seat.width)
    const dy = Math.max(seat.y - y, 0, y - seat.y - seat.height)
    const far = dx * dx + dy * dy
    if (far < least) {
      least = far
      near = seat
    }
  }
  if (!near) return { zone: 'right', cell: '', column: '' }
  const across = (x - near.x) / near.width
  const down = (y - near.y) / near.height
  const side = Math.min(0.24, 60 / near.width)
  const end = Math.min(0.27, 80 / near.height)
  const zone: Zone =
    across < side
      ? 'left'
      : across > 1 - side
        ? 'right'
        : down < end
          ? 'top'
          : down > 1 - end
            ? 'bottom'
            : 'center'
  return { zone, cell: near.cell.id, column: near.column.id }
}

/** Who sits with whom, to tell a move from putting a panel back. */
export const shapeOf = (desk: Desk): string =>
  desk
    .map((column) => column.cells.map((c) => c.panels.join('+')).join('/'))
    .join('|')
