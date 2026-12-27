// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { board, chartAt, onPair, open, viewOf, webAt } from '../board'

describe('writing down a board', () => {
  test('columns, cells and tabs come out in the order they are written', () => {
    expect(
      board(
        [70, [60, 'chart'], [40, 'trades', 'positions']],
        [30, [100, 'orderbook']],
      ),
    ).toEqual({
      version: 1,
      columns: [
        {
          id: 'col-1',
          widthPercent: 70,
          cells: [
            {
              id: 'cell-1-1',
              heightPercent: 60,
              activeTabIndex: 0,
              panes: [{ id: 'pane-chart', type: 'chart' }],
            },
            {
              id: 'cell-1-2',
              heightPercent: 40,
              activeTabIndex: 0,
              panes: [
                { id: 'pane-trades', type: 'trades' },
                { id: 'pane-positions', type: 'positions' },
              ],
            },
          ],
        },
        {
          id: 'col-2',
          widthPercent: 30,
          cells: [
            {
              id: 'cell-2-1',
              heightPercent: 100,
              activeTabIndex: 0,
              panes: [{ id: 'pane-orderbook', type: 'orderbook' }],
            },
          ],
        },
      ],
    })
  })

  test('a cell opens on the tab that says so', () => {
    const [column] = board([100, [100, 'positions', open('trades')]]).columns
    expect(column.cells[0].activeTabIndex).toBe(1)
    expect(column.cells[0].panes[1]).toEqual({
      id: 'pane-trades',
      type: 'trades',
    })
  })

  test('the same panel twice keeps two ids, and only the plain one is plain', () => {
    const panes = board([
      100,
      [40, chartAt('1d')],
      [30, 'chart'],
      [30, 'chart'],
    ]).columns[0].cells.flatMap((cell) => cell.panes)
    expect(panes.map((pane) => pane.id)).toEqual([
      'pane-chart-1d',
      'pane-chart',
      'pane-chart-2',
    ])
    expect(panes[0].overrides).toEqual({ 'active-timeframe': '1d' })
    expect(panes[1].overrides).toBeUndefined()
  })

  test('what a panel is pinned to', () => {
    const pair = { pairKey: 'BTC-USDT', market: 'okx' }
    const panes = board([
      100,
      [100, viewOf('movers', 'losers'), onPair('news', pair), webAt('x')],
    ]).columns[0].cells[0].panes
    expect(panes.map((pane) => pane.overrides)).toEqual([
      { view: 'losers' },
      { 'active-pair': pair },
      { site: 'x' },
    ])
  })
})
