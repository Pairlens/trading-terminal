// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The two seams of a board, and the only chrome between panels.
 *
 * The board draws exactly one line: a hairline between two panels stacked in
 * the same column. Columns are separated by ground showing through, never by a
 * rule, because a vertical line beside a horizontal one is what makes a board
 * read as a spreadsheet.
 *
 * Both are for changing sizes first and decoration second. The size snaps at a
 * quarter, a third, a half and their opposites, and the two sizes are said
 * large on the panels themselves while you pull. With the keyboard, the arrows
 * do the same in steps.
 */
import { useTranslation } from 'react-i18next'
import { COLUMN_GAP, COLUMN_PAD, RULE } from './geometry'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { PlacedBoard, PlacedCell, PlacedColumn } from './geometry'
import type { LayoutAction, TerminalLayout } from '@/lib/layout/types'

/** Sizes worth stopping at, in per cent. */
const STOPS = [20, 25, 100 / 3, 40, 50, 60, 200 / 3, 75]
const NEAR = 0.9
/** Under these a panel cannot say anything any more. */
const LEAST = { column: 15, row: 12 }

export type Pull = {
  /** The id of the column or cell after the seam. */
  id: string
  kind: 'column' | 'row'
  layout: TerminalLayout
  snap: boolean
  /** What the two sides measure now, in per cent. */
  shares: [number, number]
}

type SeamsProps = {
  board: PlacedBoard
  layout: TerminalLayout
  size: { w: number; h: number }
  pull: Pull | null
  onPull: (pull: Pull | null) => void
  dispatch: (action: LayoutAction) => void
}

type Side = { share: number }

/** Move the seam between two sides, stopping where it is worth stopping. */
export function split(
  [before, after]: [Side, Side],
  delta: number,
  least: number,
  snaps: boolean,
): { shares: [number, number]; snap: boolean } {
  const sum = before.share + after.share
  const low = Math.min(least, before.share, after.share)
  let share = Math.max(low, Math.min(sum - low, before.share + delta))
  let snap = false
  if (snaps) {
    const stops = [...STOPS, ...STOPS.map((stop) => sum - stop), sum / 2]
    const stop = stops.find(
      (at) => Math.abs(share - at) < NEAR && at >= low && sum - at >= low,
    )
    if (stop !== undefined) {
      share = stop
      snap = true
    }
  }
  return { shares: [share, sum - share], snap }
}

export function Seams(props: SeamsProps) {
  const { board } = props
  // In the order they were made, so a line never leaves the page and comes
  // back when its neighbours change places.
  const byId = <T,>(list: Array<T>, idOf: (entry: T) => string) =>
    [...list].sort((a, b) => (idOf(a) < idOf(b) ? -1 : 1))
  return (
    <>
      {byId(
        board.columns.filter((c) => c.at > 0),
        (c) => c.column.id,
      ).map((column) => (
        <ColumnSeam key={column.column.id} column={column} {...props} />
      ))}
      {byId(
        board.cells.filter((c) => c.at > 0),
        (c) => c.cell.id,
      ).map((cell) => (
        <RowSeam key={cell.cell.id} placed={cell} {...props} />
      ))}
    </>
  )
}

/** Follow the pointer until it lets go. */
function follow(
  event: ReactPointerEvent,
  onMove: (e: PointerEvent) => void,
  onEnd: () => void,
): void {
  event.preventDefault()
  const end = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', end)
    onEnd()
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', end)
  window.addEventListener('pointercancel', end)
}

/** Arrow keys on a line: a small step, or a big one with Shift. */
function stepOf(event: KeyboardEvent, less: string, more: string): number {
  const step = event.shiftKey ? 10 : 2
  return event.key === less ? -step : event.key === more ? step : 0
}

function ColumnSeam({
  column,
  layout,
  size,
  pull,
  onPull,
  dispatch,
}: SeamsProps & { column: PlacedColumn }) {
  const { t } = useTranslation()
  const { id } = column.column
  const at = layout.columns.findIndex((entry) => entry.id === id)
  const before = layout.columns.at(at - 1)
  const after = layout.columns.at(at)
  if (at < 1 || !before || !after) return null

  const sides: [Side, Side] = [
    { share: before.widthPercent },
    { share: after.widthPercent },
  ]
  const resized = (shares: [number, number]): TerminalLayout => ({
    ...layout,
    columns: layout.columns.map((entry, i) =>
      i === at - 1 || i === at
        ? { ...entry, widthPercent: shares[i - at + 1] }
        : entry,
    ),
  })
  const commit = (next: TerminalLayout) =>
    dispatch({
      type: 'RESIZE_COLUMNS',
      widths: next.columns.map((entry) => entry.widthPercent),
    })
  const room = size.w - COLUMN_GAP * (layout.columns.length - 1)
  const pulled = pull?.id === id && pull.kind === 'column' ? pull : null

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('layout.resizeColumns')}
      aria-valuenow={Math.round(before.widthPercent)}
      aria-valuemin={LEAST.column}
      aria-valuemax={Math.round(
        before.widthPercent + after.widthPercent - LEAST.column,
      )}
      tabIndex={0}
      data-pulled={pulled ? (pulled.snap ? 'snap' : '') : undefined}
      className="board-seam board-seam-column"
      style={{
        left: column.x - COLUMN_GAP - 4,
        top: 0,
        width: COLUMN_GAP + 8,
        height: size.h,
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        let last: TerminalLayout | null = null
        const from = event.clientX
        const pullTo = (x: number) => {
          const moved = split(
            sides,
            ((x - from) / room) * 100,
            LEAST.column,
            true,
          )
          last = resized(moved.shares)
          onPull({ id, kind: 'column', layout: last, ...moved })
        }
        pullTo(from)
        follow(
          event,
          (e) => pullTo(e.clientX),
          () => {
            onPull(null)
            if (last) commit(last)
          },
        )
      }}
      onKeyDown={(event) => {
        const step = stepOf(event, 'ArrowLeft', 'ArrowRight')
        if (!step) return
        event.preventDefault()
        commit(resized(split(sides, step, LEAST.column, false).shares))
      }}
    />
  )
}

function RowSeam({
  placed,
  board,
  layout,
  size,
  pull,
  onPull,
  dispatch,
}: SeamsProps & { placed: PlacedCell }) {
  const { t } = useTranslation()
  const { id } = placed.cell
  const above = board.cells.find(
    (entry) =>
      entry.column.id === placed.column.id && entry.at === placed.at - 1,
  )
  if (!above) return null

  const style = {
    left: placed.x,
    top: placed.y - RULE,
    width: placed.w,
    height: RULE,
  }
  // Beside something sized by its own content there is nothing to pull.
  if (above.fit || placed.fit) {
    return (
      <div
        aria-hidden
        data-pane-seam=""
        className="board-seam board-seam-row"
        style={style}
      />
    )
  }

  const mates = board.cells.filter(
    (entry) => entry.column.id === placed.column.id && !entry.fit,
  )
  // Per cent of what the resizable ones share, which is what you see.
  const total = mates.reduce((sum, entry) => sum + entry.cell.heightPercent, 0)
  const toShare = (percent: number) => (percent / total) * 100
  const sides: [Side, Side] = [
    { share: toShare(above.cell.heightPercent) },
    { share: toShare(placed.cell.heightPercent) },
  ]
  const room = mates.reduce((sum, entry) => sum + entry.h, 0)
  const resized = ([a, b]: [number, number]): TerminalLayout => ({
    ...layout,
    columns: layout.columns.map((column) =>
      column.id === placed.column.id
        ? {
            ...column,
            cells: column.cells.map((cell) =>
              cell.id === above.cell.id
                ? { ...cell, heightPercent: (a * total) / 100 }
                : cell.id === id
                  ? { ...cell, heightPercent: (b * total) / 100 }
                  : cell,
            ),
          }
        : column,
    ),
  })
  const commit = (next: TerminalLayout) =>
    dispatch({
      type: 'RESIZE_CELLS',
      columnId: placed.column.id,
      heights:
        next.columns
          .find((column) => column.id === placed.column.id)
          ?.cells.map((cell) => cell.heightPercent) ?? [],
    })
  const pulled = pull?.id === id && pull.kind === 'row' ? pull : null

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t('layout.resizeRows')}
      aria-valuenow={Math.round(sides[0].share)}
      aria-valuemin={LEAST.row}
      aria-valuemax={Math.round(sides[0].share + sides[1].share - LEAST.row)}
      tabIndex={0}
      data-pane-seam=""
      data-pulled={pulled ? (pulled.snap ? 'snap' : '') : undefined}
      className="board-seam board-seam-row"
      style={style}
      onPointerDown={(event) => {
        if (event.button !== 0 || size.h <= COLUMN_PAD * 2) return
        let last: TerminalLayout | null = null
        const from = event.clientY
        const pullTo = (y: number) => {
          const moved = split(sides, ((y - from) / room) * 100, LEAST.row, true)
          last = resized(moved.shares)
          onPull({ id, kind: 'row', layout: last, ...moved })
        }
        pullTo(from)
        follow(
          event,
          (e) => pullTo(e.clientY),
          () => {
            onPull(null)
            if (last) commit(last)
          },
        )
      }}
      onKeyDown={(event) => {
        const step = stepOf(event, 'ArrowUp', 'ArrowDown')
        if (!step) return
        event.preventDefault()
        commit(resized(split(sides, step, LEAST.row, false).shares))
      }}
    />
  )
}

/** The two sizes, said on the panels they belong to. */
export function Shares({ board, pull }: { board: PlacedBoard; pull: Pull }) {
  const [before, after] = pull.shares
  let boxes: Array<{ x: number; y: number }> = []
  if (pull.kind === 'column') {
    const at = board.columns.findIndex((entry) => entry.column.id === pull.id)
    boxes = board.columns
      .slice(at - 1, at + 1)
      .map((entry) => ({ x: entry.x + entry.w / 2, y: entry.h / 2 }))
  } else {
    const at = board.cells.findIndex((entry) => entry.cell.id === pull.id)
    boxes = board.cells
      .slice(at - 1, at + 1)
      .map((entry) => ({ x: entry.x + entry.w / 2, y: entry.y + entry.h / 2 }))
  }
  return boxes.map((box, i) => (
    <span
      key={i}
      aria-hidden
      className="board-share"
      style={{ left: box.x, top: box.y }}
    >
      {Math.round(i ? after : before)}%
    </span>
  ))
}
