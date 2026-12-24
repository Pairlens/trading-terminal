// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Which place a panel in your hand means, by pointer and by arrow. */
import { describe, expect, test } from 'bun:test'

import { everyPlace, findPlace, nextPlace } from '../find-place'
import { placeBoard } from '../geometry'
import { split } from '../seams'
import type { DropTarget } from '@/lib/layout/moves'
import type { TerminalLayout } from '@/lib/layout/types'

const layout: TerminalLayout = {
  version: 1,
  columns: [
    {
      id: 'left',
      widthPercent: 70,
      cells: [
        {
          id: 'main',
          heightPercent: 60,
          activeTabIndex: 0,
          panes: [{ id: 'chart', type: 'chart' }],
        },
        {
          id: 'tabs',
          heightPercent: 40,
          activeTabIndex: 0,
          panes: [
            { id: 'trades', type: 'trades' },
            { id: 'depth', type: 'depth' },
          ],
        },
      ],
    },
    {
      id: 'right',
      widthPercent: 30,
      cells: [
        {
          id: 'side',
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [{ id: 'book', type: 'book' }],
        },
      ],
    },
  ],
}
const size = { w: 1200, h: 800 }
const board = placeBoard(layout, size, {}, new Map())
const letters = new Map([
  ['trades', 40],
  ['depth', 40],
  ['book', 60],
  ['chart', 40],
])
const holding = (id: string) => ({
  paneIds: [id],
  lead: id,
  grip: null,
  from: 0,
})
const over = (x: number, y: number, id = 'book') =>
  findPlace(x, y, {
    layout,
    board,
    size,
    letters,
    hold: holding(id),
    current: null,
  })
const main = board.cellOf('chart')!
const row = board.cellOf('trades')!

describe('findPlace', () => {
  test('the edges split, the middle joins', () => {
    const x = main.x + main.w / 2
    expect(over(x, main.y + main.h * 0.08)?.zone).toBe('top')
    expect(over(x, main.y + main.h * 0.92)?.zone).toBe('bottom')
    expect(over(x, main.y + main.h / 2)).toMatchObject({
      zone: 'center',
      cellId: 'main',
    })
    expect(over(main.x + main.w * 0.05, main.y + main.h / 2)?.zone).toBe('left')
  })

  test('on a row of names, between two of them', () => {
    expect(over(row.x + 2, row.y + 10)).toMatchObject({
      zone: 'tab',
      cellId: 'tabs',
      index: 0,
    })
    expect(over(row.x + 400, row.y + 10)).toMatchObject({
      zone: 'tab',
      index: 2,
    })
  })

  test('well outside the board means never mind', () => {
    expect(over(-300, 300)).toBeNull()
  })
})

describe('with the arrows', () => {
  const places = everyPlace(layout, holding('book'))
  const boxed = places.map((target) => {
    const cell = board.cells.find((c) => c.cell.id === target.cellId)!
    const half = cell.h / 2
    return {
      target,
      box: {
        ...cell,
        y: target.zone === 'bottom' ? cell.y + half : cell.y,
        h: target.zone === 'center' ? cell.h : half,
      },
    }
  })

  test('every place is offered once, and none that changes nothing', () => {
    const names = places.map((p) => `${p.zone} ${p.cellId} ${p.index ?? ''}`)
    expect(new Set(names).size).toBe(names.length)
    expect(places.some((p) => p.cellId === 'side')).toBe(false)
  })

  test('left from the book lands on the other column', () => {
    const from = board.cellOf('book')!
    const next = nextPlace(from, boxed, { x: -1, y: 0 }) as DropTarget
    expect(next.columnId).toBe('left')
  })

  test('nothing further that way', () => {
    const from = board.cellOf('book')!
    expect(nextPlace(from, boxed, { x: 1, y: 0 })).toBeNull()
  })
})

describe('split', () => {
  const sides = [{ share: 70 }, { share: 30 }] as Parameters<typeof split>[0]

  test('what one side gains the other gives', () => {
    const { shares } = split(sides, 7, 10, false)
    expect(shares).toEqual([77, 23])
  })

  test('neither side gets smaller than the least', () => {
    expect(split(sides, 60, 10, false).shares).toEqual([90, 10])
    expect(split(sides, -90, 10, false).shares).toEqual([10, 90])
  })

  test('it stops at the even halves when you are near', () => {
    expect(split(sides, -19.6, 10, true)).toEqual({
      shares: [50, 50],
      snap: true,
    })
    expect(split(sides, -19.6, 10, false).snap).toBe(false)
  })
})
