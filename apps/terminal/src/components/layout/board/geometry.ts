// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every measure of the board, in pixels from its top left corner.
 *
 * The board is flat: columns, lines, title rows and panels are all placed
 * from here, side by side in one element. That is what lets a panel travel
 * from one end to the other without being taken down and built again, so a
 * chart keeps its zoom and a list its scroll while you rearrange around it.
 *
 * No React and no DOM, so the arithmetic can be tested as arithmetic.
 */
import type {
  LayoutCell,
  LayoutColumn,
  PaneDefinition,
  PaneInstance,
  TerminalLayout,
} from '@/lib/layout/types'

export type Rect = { x: number; y: number; w: number; h: number }

/** Ground between two columns. */
export const COLUMN_GAP = 10
/** Inside a column's card, on all four sides. */
export const COLUMN_PAD = 12
/** Between two stacked panels: air, a hairline, air. */
export const RULE = 24
/** Between a title row and what it names. */
export const HEAD_GAP = 6

/** What a cell reserves when its pane declares no `minHeight` of its own. */
export const DEFAULT_MIN_HEIGHT = 100

type Definitions = Record<string, PaneDefinition>

/**
 * Panes that have something better to say than their name. The chart is about
 * an instrument and its price, and a row reading "Chart" above that was the
 * one word on the board nobody needed. A prediction event is its question.
 * The four launchpad columns are a sequence read from left to right, so their
 * names are the headings of it.
 * Not a manifest field on purpose: a plugin's pane always says whose it is.
 */
export const OWN_TITLE: ReadonlySet<string> = new Set([
  'chart',
  'event-header',
  'meme-new',
  'meme-graduating',
  'meme-graduated',
  'meme-legendary',
])

/** Panes that colour the column they have to themselves. */
const COLUMN_COLOR: Readonly<Record<string, string>> = {
  'meme-legendary': 'var(--legendary)',
}

export function columnColor(column: LayoutColumn): string | undefined {
  const [cell, ...others] = column.cells
  if (others.length > 0 || cell?.panes.length !== 1) return undefined
  return COLUMN_COLOR[cell.panes[0].type]
}

/** A website is a tab even alone: its name is the page, and pages have company. */
const TAB: ReadonlySet<string> = new Set(['web'])

export type HeadKind = 'tabs' | 'name' | 'own' | 'none'

/** What a cell shows on top: its tabs, a name, the pane's own title, nothing. */
export function headKind(cell: LayoutCell, defs: Definitions): HeadKind {
  if (cell.panes.length !== 1) return cell.panes.length ? 'tabs' : 'none'
  const [pane] = cell.panes
  if (OWN_TITLE.has(pane.type)) return 'own'
  if (TAB.has(pane.type)) return 'tabs'
  return defs[pane.type]?.compact ? 'none' : 'name'
}

export const HEAD_HEIGHT: Record<HeadKind, number> = {
  tabs: 28,
  name: 20,
  own: 0,
  none: 0,
}

/** The room the title row takes, air under it included. */
export const headSpace = (head: HeadKind) =>
  HEAD_HEIGHT[head] ? HEAD_HEIGHT[head] + HEAD_GAP : 0

/** Sized by its content rather than by you: the ticket, the risk strip. */
export function isFitCell(cell: LayoutCell, defs: Definitions): boolean {
  return (
    cell.panes.length === 1 && defs[cell.panes[0].type]?.fitContent === true
  )
}

/** The height of a one-line strip, such as the risk limits. */
const STRIP = 20

function isStrip(cell: LayoutCell, defs: Definitions): boolean {
  return cell.panes.length === 1 && defs[cell.panes[0].type]?.compact === true
}

/** The tallest `minHeight` among a cell's panes: a row of tabs is one cell. */
export function cellMinHeight(cell: LayoutCell, defs: Definitions): number {
  return cell.panes.reduce(
    (px, pane) =>
      Math.max(px, defs[pane.type]?.minHeight ?? DEFAULT_MIN_HEIGHT),
    0,
  )
}

/**
 * How tall a cell sized by its content may grow before its neighbours pay.
 *
 * Its natural height comes off the column before anything else gets a pixel:
 * on a 720px-tall window a prediction ticket 606px tall left the order book
 * above it at literally zero. The cap hands every other cell the `minHeight`
 * its pane declared, pays for the rules in between, and lets the content-sized
 * ones split what is left. It binds only when a neighbour would be squeezed
 * below reading; past it the cell scrolls.
 */
export function fitCellMaxHeight(
  cells: ReadonlyArray<LayoutCell>,
  inside: number,
  defs: Definitions,
): number {
  const fit = cells.filter((cell) => isFitCell(cell, defs)).length
  const reserved =
    (cells.length - 1) * RULE +
    cells
      .filter((cell) => !isFitCell(cell, defs))
      .reduce((px, cell) => px + cellMinHeight(cell, defs), 0)
  return Math.max(0, (inside - reserved) / Math.max(1, fit))
}

export type PlacedColumn = Rect & { column: LayoutColumn; at: number }

export type PlacedCell = Rect & {
  cell: LayoutCell
  column: LayoutColumn
  at: number
  head: HeadKind
  fit: boolean
  /** What is under the title row. */
  body: Rect
}

export type PlacedBoard = {
  columns: Array<PlacedColumn>
  cells: Array<PlacedCell>
  cellOf: (paneId: string) => PlacedCell | undefined
}

export function placeBoard(
  layout: TerminalLayout,
  size: { w: number; h: number },
  defs: Definitions,
  /** Measured heights of what is inside the content-sized panes, by pane. */
  natural: ReadonlyMap<string, number>,
): PlacedBoard {
  const columns: Array<PlacedColumn> = []
  const cells: Array<PlacedCell> = []
  const byPane = new Map<string, PlacedCell>()

  const room = Math.max(0, size.w - COLUMN_GAP * (layout.columns.length - 1))
  const share = layout.columns.reduce((sum, c) => sum + c.widthPercent, 0) || 1
  let spent = 0
  layout.columns.forEach((column, at) => {
    const x = Math.round((room * spent) / share) + COLUMN_GAP * at
    spent += column.widthPercent
    const w = Math.round((room * spent) / share) + COLUMN_GAP * at - x
    columns.push({ x, y: 0, w, h: size.h, column, at })

    const inside = Math.max(0, size.h - COLUMN_PAD * 2)
    const cap = fitCellMaxHeight(column.cells, inside, defs)
    const heads = column.cells.map((cell) => headKind(cell, defs))
    const fitted = column.cells.map((cell, i) => {
      if (!isFitCell(cell, defs)) return null
      const [pane] = cell.panes
      const own =
        (natural.get(pane.id) ?? defs[pane.type]?.minHeight ?? 0) +
        headSpace(heads[i])
      return Math.round(Math.min(own, cap))
    })
    const shares = () => {
      const share = column.cells.reduce(
        (sum, c, i) => sum + (fitted[i] === null ? c.heightPercent : 0),
        0,
      )
      const taken = fitted.reduce<number>((sum, h) => sum + (h ?? 0), 0)
      const room = inside - RULE * (column.cells.length - 1) - taken
      return [share || 1, Math.max(0, room)] as const
    }
    // A strip is one line of words, however little of the column it was given.
    const [all, before] = shares()
    column.cells.forEach((cell, i) => {
      const small = (before * cell.heightPercent) / all < STRIP
      if (small && fitted[i] === null && isStrip(cell, defs)) fitted[i] = STRIP
    })
    const [flexShare, flexRoom] = shares()

    let y = COLUMN_PAD
    let used = 0
    column.cells.forEach((cell, i) => {
      let h = fitted[i]
      if (h === null) {
        const from = Math.round((flexRoom * used) / flexShare)
        used += cell.heightPercent
        h = Math.round((flexRoom * used) / flexShare) - from
      }
      const head = heads[i]
      const top = headSpace(head)
      const box = {
        x: x + COLUMN_PAD,
        y,
        w: Math.max(0, w - COLUMN_PAD * 2),
        h,
      }
      const placed: PlacedCell = {
        ...box,
        cell,
        column,
        at: i,
        head,
        fit: isFitCell(cell, defs),
        body: { ...box, y: y + top, h: Math.max(0, h - top) },
      }
      cells.push(placed)
      for (const pane of cell.panes) byPane.set(pane.id, placed)
      y += h + RULE
    })
  })

  return { columns, cells, cellOf: (paneId) => byPane.get(paneId) }
}

// ── The names in a row ──────────────────────────────────────────────

/** What a name needs around its own letters, on both sides together. */
export const NAME_PAD = 20
/** An icon alone, once the row is too short for every name. */
export const NAME_ICON = 30
export const NAME_GAP = 2
/** The least a name may take, with many of them in a narrow column. */
const ICON_LEAST = 16
const OPEN_LEAST = 72
/** The close and the grip at the end of the row, and the gaps before them. */
export const ROW_ENDS = 56
/** Behind the names of a cell with a website: open another page. */
export const NEW_TAB = 30
/** Below this, what a pane has to say beside its name is not worth a line. */
const ROW_ASIDE = 92
/** What a name grows by while it is in your hand. */
export const NAME_HELD = 6

export const opensTabs = (cell: LayoutCell) =>
  cell.panes.some((pane) => TAB.has(pane.type))

export type PlacedName = { x: number; w: number; icon: boolean }

/**
 * Where each name sits. When they do not all fit, the ones that are not open
 * shrink to their icon; the open one always says its name, or as much of it as
 * there is room for. A row of ten websites still ends before the close button.
 */
export function placeNames(
  cell: LayoutCell,
  width: number,
  letters: ReadonlyMap<string, number>,
  held?: string,
): { names: Map<string, PlacedName>; width: number; crowded: boolean } {
  const wide = (paneId: string) =>
    (letters.get(paneId) ?? 60) + NAME_PAD + (paneId === held ? NAME_HELD : 0)
  const full = cell.panes.reduce(
    (sum, pane) => sum + wide(pane.id) + NAME_GAP,
    -NAME_GAP,
  )
  const room = width - ROW_ENDS - (opensTabs(cell) ? NEW_TAB : 0)
  const tight = cell.panes.length > 1 && full > room
  const isIcon = (pane: PaneInstance, i: number) =>
    tight && pane.id !== held && i !== cell.activeTabIndex
  const icons = cell.panes.filter(isIcon).length
  const words = cell.panes.length - icons
  const iconWidth = Math.max(
    ICON_LEAST,
    Math.min(
      NAME_ICON,
      icons ? (room - words * (OPEN_LEAST + NAME_GAP)) / icons - NAME_GAP : 0,
    ),
  )
  const wordWidth =
    icons || cell.panes.length === 1
      ? Math.max(
          OPEN_LEAST,
          (room - icons * (iconWidth + NAME_GAP)) / words - NAME_GAP,
        )
      : Infinity
  const names = new Map<string, PlacedName>()
  let x = 0
  cell.panes.forEach((pane, i) => {
    const icon = isIcon(pane, i)
    const w = icon
      ? iconWidth
      : pane.id === held
        ? wide(pane.id)
        : Math.min(wide(pane.id), wordWidth)
    names.set(pane.id, { x, w, icon })
    x += w + NAME_GAP
  })
  const end = Math.max(0, x - NAME_GAP)
  return {
    names,
    width: end,
    crowded: cell.panes.length > 1 && end > room - ROW_ASIDE,
  }
}
