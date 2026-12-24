// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { findPane, isPlace, putPanes, takePanes } from '../moves'
import { layoutReducer } from '../reducer'
import type { DropTarget } from '../moves'
import type { LayoutAction, LayoutCell, TerminalLayout } from '../types'

const cell = (
  id: string,
  heightPercent: number,
  ...panes: Array<string>
): LayoutCell => ({
  id,
  heightPercent,
  activeTabIndex: 0,
  panes: panes.map((pane) => ({ id: pane, type: pane })),
})

const board: TerminalLayout = {
  version: 1,
  columns: [
    {
      id: 'left',
      widthPercent: 70,
      cells: [
        cell('main', 60, 'chart'),
        cell('tabs', 38, 'positions', 'trades', 'depth'),
        cell('strip', 2, 'risk'),
      ],
    },
    {
      id: 'right',
      widthPercent: 30,
      cells: [cell('side', 100, 'book')],
    },
  ],
}

const at = (
  zone: DropTarget['zone'],
  cellId: string,
  columnId: string,
  index?: number,
): DropTarget => ({ zone, cellId, columnId, index })

const pane = (id: string) => findPane(board, id)!.pane
const ids = { cellId: 'new-cell', columnId: 'new-column' }
const move = (target: DropTarget, ...panes: Array<string>) =>
  putPanes(board, panes.map(pane), target, panes[0], ids)

/** Every pane on a board, with the cell it is in. */
const read = (layout: TerminalLayout) =>
  layout.columns.map((column) =>
    column.cells.map((entry) => entry.panes.map((p) => p.id).join(' ')),
  )

const whole = (layout: TerminalLayout) => {
  const sum = (list: Array<number>) => list.reduce((a, b) => a + b, 0)
  expect(sum(layout.columns.map((c) => c.widthPercent))).toBeCloseTo(100)
  for (const column of layout.columns) {
    expect(sum(column.cells.map((c) => c.heightPercent))).toBeCloseTo(100)
  }
}

describe('putPanes', () => {
  test('as a tab, open, and its old column goes away with it', () => {
    const next = move(at('center', 'main', 'left'), 'book')
    expect(read(next)).toEqual([
      ['chart book', 'positions trades depth', 'risk'],
    ])
    expect(next.columns[0].cells[0].activeTabIndex).toBe(1)
    whole(next)
  })

  test('between two names', () => {
    const next = move(at('tab', 'tabs', 'left', 1), 'book')
    expect(read(next)[0][1]).toBe('positions book trades depth')
    expect(next.columns[0].cells[1].activeTabIndex).toBe(1)
  })

  test('a tab changes its place in its own row', () => {
    const next = move(at('tab', 'tabs', 'left', 2), 'positions')
    expect(read(next)[0][1]).toBe('trades depth positions')
  })

  test('split: half the height of the cell it lands on', () => {
    const next = move(at('bottom', 'main', 'left'), 'trades')
    expect(read(next)[0]).toEqual([
      'chart',
      'trades',
      'positions depth',
      'risk',
    ])
    const [chart, trades] = next.columns[0].cells
    expect(trades.id).toBe('new-cell')
    expect(trades.heightPercent).toBeCloseTo(chart.heightPercent)
    whole(next)
  })

  test('beside a one-line strip the whole column makes room', () => {
    const next = move(at('top', 'strip', 'left'), 'book')
    const book = next.columns[0].cells[2]
    expect(book.panes[0].id).toBe('book')
    expect(book.heightPercent).toBeGreaterThan(15)
    whole(next)
  })

  test('a new column, on either side', () => {
    expect(read(move(at('left', 'main', 'left'), 'trades'))[0]).toEqual([
      'trades',
    ])
    expect(read(move(at('right', 'side', 'right'), 'trades'))[2]).toEqual([
      'trades',
    ])
    whole(move(at('right', 'main', 'left'), 'trades'))
  })

  test('all the tabs of a row go together', () => {
    const next = move(
      at('top', 'side', 'right'),
      'positions',
      'trades',
      'depth',
    )
    expect(read(next)).toEqual([
      ['chart', 'risk'],
      ['positions trades depth', 'book'],
    ])
  })

  test('an empty square is filled, not kept as a tab', () => {
    const grid: TerminalLayout = {
      ...board,
      columns: [
        board.columns[0],
        { id: 'right', widthPercent: 30, cells: [cell('hole', 100, 'empty')] },
      ],
    }
    const next = putPanes(
      grid,
      [pane('trades')],
      at('center', 'hole', 'right'),
      'trades',
      ids,
    )
    expect(read(next)[1]).toEqual(['trades'])
  })
})

test('takePanes keeps the tab you were reading open', () => {
  const reading = structuredClone(board)
  reading.columns[0].cells[1].activeTabIndex = 2
  const row = takePanes(reading, ['positions']).columns[0].cells[1]
  expect(row.panes[row.activeTabIndex].id).toBe('depth')
})

describe('isPlace', () => {
  test('nowhere that would change nothing', () => {
    // A panel alone in its cell, onto itself.
    for (const zone of ['center', 'top', 'bottom'] as const) {
      expect(isPlace(board, ['chart'], at(zone, 'main', 'left'))).toBe(false)
    }
    // A column of one panel, to the side of itself.
    expect(isPlace(board, ['book'], at('right', 'side', 'right'))).toBe(false)
    expect(isPlace(board, ['trades'], at('center', 'tabs', 'left'))).toBe(false)
  })

  test('a tab can split its own row', () => {
    expect(isPlace(board, ['trades'], at('top', 'tabs', 'left'))).toBe(true)
  })

  test('eight columns are enough', () => {
    const wide: TerminalLayout = {
      version: 1,
      columns: Array.from({ length: 8 }, (_, i) => ({
        id: `c${i}`,
        widthPercent: 12.5,
        cells: [cell(`k${i}`, 100, `p${i}`, `q${i}`)],
      })),
    }
    expect(isPlace(wide, ['p0'], at('left', 'k3', 'c3'))).toBe(false)
    expect(isPlace(wide, ['p0'], at('top', 'k3', 'c3'))).toBe(true)
  })
})

describe('taking a move back', () => {
  const reduce = (state: TerminalLayout, action: LayoutAction) =>
    layoutReducer(state, action, {})
  const paneIds = ['book']
  const moved = reduce(board, {
    type: 'MOVE_PANES',
    paneIds,
    lead: 'book',
    target: at('bottom', 'main', 'left'),
    ids,
  })
  const undo: LayoutAction = {
    type: 'UNDO_MOVE',
    paneIds,
    before: board,
    after: moved,
  }

  test('the board is exactly what it was', () => {
    expect(reduce(moved, undo)).toEqual(board)
  })

  test('what you did in the meantime stays', () => {
    const later = reduce(moved, {
      type: 'SET_ACTIVE_TAB',
      cellId: 'tabs',
      tabIndex: 2,
    })
    const back = reduce(later, undo)
    expect(read(back)).toEqual(read(board))
    expect(findPane(back, 'depth')!.cell.activeTabIndex).toBe(2)
  })

  test('a panel that was closed since is not brought back', () => {
    const closed = reduce(moved, {
      type: 'REMOVE_PANE',
      cellId: 'new-cell',
      paneId: 'book',
    })
    expect(findPane(reduce(closed, undo), 'book')).toBeNull()
  })
})
