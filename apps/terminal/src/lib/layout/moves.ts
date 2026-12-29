// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a panel can go, and what the board looks like once it is there.
 *
 * Pure on purpose, and shared by the two that need the same answer: the board
 * draws the result while the panel is still in your hand, and the reducer
 * writes it down when you let go.
 */
import { layoutId, normalizeLayout } from './utils'
import type {
  LayoutCell,
  LayoutColumn,
  PaneInstance,
  TerminalLayout,
} from './types'

/**
 * A place on the board.
 *
 *   tab            between two names of a cell's row, at `index`
 *   center         on top of the cell, as its last tab
 *   top, bottom    half of the cell
 *   left, right    a new column beside the cell's column
 */
export type DropTarget = {
  zone: 'tab' | 'center' | 'top' | 'bottom' | 'left' | 'right'
  cellId: string
  columnId: string
  index?: number
}

/** Each kind of move has its own colour and its own picture. */
export type MoveKind = 'tab' | 'top' | 'bottom' | 'column'

export const MOVE_KIND: Record<DropTarget['zone'], MoveKind> = {
  tab: 'tab',
  center: 'tab',
  top: 'top',
  bottom: 'bottom',
  left: 'column',
  right: 'column',
}

/** More than this and none of them can show anything. */
export const MAX_COLUMNS = 8

/** What a new cell or column asks for next to the ones already there. */
const NEW_SHARE = 25
/** Under this much of a column, half a cell is no use to anyone. */
const SMALLEST_HALF = 6

export function sameTarget(
  a: DropTarget | null,
  b: DropTarget | null,
): boolean {
  if (!a || !b) return a === b
  return a.zone === b.zone && a.cellId === b.cellId && a.index === b.index
}

/** Which column and cell a pane is in. */
export function findPane(layout: TerminalLayout, paneId: string) {
  for (const column of layout.columns) {
    for (const cell of column.cells) {
      const index = cell.panes.findIndex((pane) => pane.id === paneId)
      if (index !== -1) return { column, cell, index, pane: cell.panes[index] }
    }
  }
  return null
}

/** A grid's "Add a pane" squares give way to the first real panel. */
const isPlaceholder = (cell: LayoutCell) =>
  cell.panes.every((pane) => pane.type === 'empty')

const onlyCharts = (panes: ReadonlyArray<PaneInstance>) =>
  panes.length > 0 && panes.every((pane) => pane.type === 'chart')

/**
 * What a new column asks for. A chart goes beside a chart to be compared with
 * it, so it is as wide as that one.
 */
export function newColumnShare(
  beside: LayoutColumn | undefined,
  panes: ReadonlyArray<PaneInstance>,
): number {
  return beside &&
    onlyCharts(panes) &&
    beside.cells.every((cell) => onlyCharts(cell.panes))
    ? beside.widthPercent
    : NEW_SHARE
}

/** Lift panes off the board. What they leave empty closes behind them. */
export function takePanes(
  layout: TerminalLayout,
  paneIds: ReadonlyArray<string>,
): TerminalLayout {
  const columns: Array<LayoutColumn> = []
  for (const column of layout.columns) {
    const cells: Array<LayoutCell> = []
    for (const cell of column.cells) {
      const open = cell.panes[cell.activeTabIndex]
      const panes = cell.panes.filter((pane) => !paneIds.includes(pane.id))
      if (panes.length === cell.panes.length) {
        cells.push(cell)
      } else if (panes.length > 0) {
        // The open tab stays open. If it is the one that left, the next one.
        const still = panes.indexOf(open)
        const before = cell.panes
          .slice(0, cell.activeTabIndex)
          .filter((pane) => panes.includes(pane)).length
        cells.push({
          ...cell,
          panes,
          activeTabIndex:
            still !== -1 ? still : Math.min(before, panes.length - 1),
        })
      }
    }
    if (cells.length > 0) columns.push({ ...column, cells })
  }
  return normalizeLayout({ ...layout, columns })
}

/**
 * Put panes in a place, off wherever they were. `ids` names the new cell and
 * column, which is how the board finds the gap it is about to draw.
 */
export function putPanes(
  layout: TerminalLayout,
  panes: ReadonlyArray<PaneInstance>,
  target: DropTarget,
  lead: string = panes[0]?.id ?? '',
  ids: { cellId: string; columnId: string } = {
    cellId: layoutId(),
    columnId: layoutId(),
  },
): TerminalLayout {
  const left = takePanes(
    layout,
    panes.map((pane) => pane.id),
  )
  const cell: LayoutCell = {
    id: ids.cellId,
    panes: [...panes],
    activeTabIndex: Math.max(
      0,
      panes.findIndex((pane) => pane.id === lead),
    ),
    heightPercent: 100,
  }

  if (target.zone === 'left' || target.zone === 'right') {
    const at = left.columns.findIndex((column) => column.id === target.columnId)
    const columns = [...left.columns]
    columns.splice(
      target.zone === 'left'
        ? Math.max(0, at)
        : at === -1
          ? columns.length
          : at + 1,
      0,
      {
        id: ids.columnId,
        widthPercent: newColumnShare(left.columns.at(at), panes),
        cells: [cell],
      },
    )
    return normalizeLayout({ ...left, columns })
  }

  return normalizeLayout({
    ...left,
    columns: left.columns.map((column) => {
      const at = column.cells.findIndex((entry) => entry.id === target.cellId)
      if (at === -1) return column
      const there = column.cells[at]
      const cells = [...column.cells]
      if (target.zone === 'tab' || target.zone === 'center') {
        const others = isPlaceholder(there) ? [] : there.panes
        const index = Math.min(target.index ?? others.length, others.length)
        const together = [
          ...others.slice(0, index),
          ...panes,
          ...others.slice(index),
        ]
        cells[at] = {
          ...there,
          panes: together,
          activeTabIndex: Math.max(
            0,
            together.findIndex((pane) => pane.id === lead),
          ),
        }
      } else {
        // Half of what is there. A one-line strip has no half to give, so
        // there the whole column makes room.
        const strip = there.heightPercent < SMALLEST_HALF * 2
        const half = there.heightPercent / 2
        if (!strip) cells[at] = { ...there, heightPercent: half }
        cells.splice(target.zone === 'top' ? at : at + 1, 0, {
          ...cell,
          heightPercent: strip ? NEW_SHARE : half,
        })
      }
      return { ...column, cells }
    }),
  })
}

/** Whether letting go there would change anything, and leave a board. */
export function isPlace(
  layout: TerminalLayout,
  paneIds: ReadonlyArray<string>,
  target: DropTarget,
): boolean {
  const column = layout.columns.find((entry) => entry.id === target.columnId)
  const cell = column?.cells.find((entry) => entry.id === target.cellId)
  if (!column || !cell) return false
  const mine = cell.panes.filter((pane) => paneIds.includes(pane.id)).length
  const alone = mine > 0 && mine === cell.panes.length

  if (target.zone === 'left' || target.zone === 'right') {
    return (
      !(alone && column.cells.length === 1) &&
      layout.columns.length < MAX_COLUMNS
    )
  }
  // An empty square has no halves: it is filled whole.
  if (
    target.zone !== 'center' &&
    target.zone !== 'tab' &&
    isPlaceholder(cell)
  ) {
    return false
  }
  return !(alone || (mine > 0 && target.zone === 'center'))
}
