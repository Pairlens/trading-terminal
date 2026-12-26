// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { layoutReducer } from '../reducer'
import type { LayoutAction, TerminalLayout } from '../types'

const board: TerminalLayout = {
  version: 1,
  columns: [
    {
      id: 'left',
      widthPercent: 70,
      cells: [
        {
          id: 'top',
          panes: [{ id: 'chart', type: 'chart' }],
          activeTabIndex: 0,
          heightPercent: 60,
        },
        {
          id: 'bottom',
          panes: [
            { id: 'positions', type: 'positions' },
            { id: 'trades', type: 'trades' },
            { id: 'depth', type: 'market-depth' },
          ],
          activeTabIndex: 1,
          heightPercent: 40,
        },
      ],
    },
    {
      id: 'right',
      widthPercent: 30,
      cells: [
        {
          id: 'side',
          panes: [{ id: 'book', type: 'orderbook' }],
          activeTabIndex: 0,
          heightPercent: 100,
        },
      ],
    },
  ],
}

const run = (state: TerminalLayout, ...actions: Array<LayoutAction>) =>
  actions.reduce((s, a) => layoutReducer(s, a, {}), state)

const shape = (layout: TerminalLayout) =>
  layout.columns.map((col) =>
    col.cells.map((cell) => cell.panes.map((p) => p.id).join('+')),
  )

describe('taking back a close', () => {
  test('puts the board back exactly, sizes and open tab included', () => {
    for (const paneId of ['chart', 'trades', 'depth', 'book']) {
      const closed = run(board, { type: 'REMOVE_PANE', paneId })
      expect(closed).not.toEqual(board)
      expect(
        run(closed, { type: 'RESTORE_PANE', paneId, before: board }),
      ).toEqual(board)
    }
  })

  test('keeps what was done in between', () => {
    const later = run(
      board,
      { type: 'REMOVE_PANE', paneId: 'trades' },
      { type: 'RESIZE_COLUMNS', widths: [50, 50] },
      { type: 'RESTORE_PANE', paneId: 'trades', before: board },
    )
    expect(shape(later)).toEqual(shape(board))
    expect(later.columns.map((c) => c.widthPercent)).toEqual([50, 50])
    // It comes back on top: that is the one you asked for.
    expect(later.columns[0].cells[1].activeTabIndex).toBe(1)
  })

  test('a cell that is gone comes back in its old place', () => {
    const later = run(
      board,
      { type: 'REMOVE_PANE', paneId: 'chart' },
      { type: 'RESIZE_COLUMNS', widths: [50, 50] },
      { type: 'RESTORE_PANE', paneId: 'chart', before: board },
    )
    expect(shape(later)).toEqual(shape(board))
  })

  test('so does a column', () => {
    const later = run(
      board,
      { type: 'REMOVE_PANE', paneId: 'book' },
      { type: 'REMOVE_PANE', paneId: 'depth' },
      { type: 'RESTORE_PANE', paneId: 'book', before: board },
    )
    expect(shape(later)).toEqual([['chart', 'positions+trades'], ['book']])
  })

  test('is only done once', () => {
    const undo: LayoutAction = {
      type: 'RESTORE_PANE',
      paneId: 'book',
      before: board,
    }
    const back = run(board, { type: 'REMOVE_PANE', paneId: 'book' }, undo)
    expect(run(back, undo)).toBe(back)
  })
})
