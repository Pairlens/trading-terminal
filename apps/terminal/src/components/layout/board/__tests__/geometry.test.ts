// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where everything on a board goes, and the shares every shipped board is
 * held to. Both are about a pane getting the room it was promised.
 */
import { describe, expect, test } from 'bun:test'

import {
  COLUMN_GAP,
  COLUMN_PAD,
  DEFAULT_MIN_HEIGHT,
  NEW_TAB,
  ROW_ENDS,
  RULE,
  cellMinHeight,
  fitCellMaxHeight,
  headKind,
  placeBoard,
  placeNames,
} from '../geometry'
import type {
  LayoutCell,
  PaneDefinition,
  TerminalLayout,
} from '@/lib/layout/types'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import { BUILTIN_WORKSPACE_TEMPLATES } from '@/lib/workspace-store/catalog'
import { contributedToTemplate } from '@/lib/workspace-store/workspace-template-registry'
import { BOOTSTRAP_PLUGINS } from '@/lib/plugins/bootstrap-bundle'

const DEFS: Record<string, PaneDefinition> = {
  chart: { minHeight: 200 } as PaneDefinition,
  orderbook: { minHeight: 100 } as PaneDefinition,
  'venue-ladder': { minHeight: 100 } as PaneDefinition,
  'trade-entry': { minHeight: 180, fitContent: true } as PaneDefinition,
  risk: { minHeight: 32, compact: true } as PaneDefinition,
  markets: {} as PaneDefinition,
}

function cell(id: string, ...types: Array<string>): LayoutCell {
  return {
    id,
    heightPercent: 50,
    activeTabIndex: 0,
    panes: types.map((type, i) => ({ id: `${id}-${i}`, type })),
  }
}

describe('cellMinHeight', () => {
  test('a tabbed cell reserves for its tallest pane, not their sum', () => {
    expect(cellMinHeight(cell('c', 'chart', 'orderbook'), DEFS)).toBe(200)
  })

  test('a pane that declares nothing still gets a floor', () => {
    expect(cellMinHeight(cell('c', 'markets'), DEFS)).toBe(DEFAULT_MIN_HEIGHT)
    expect(cellMinHeight(cell('c', 'nothing-here'), DEFS)).toBe(
      DEFAULT_MIN_HEIGHT,
    )
  })
})

describe('fitCellMaxHeight', () => {
  const cap = (...cells: Array<LayoutCell>) =>
    fitCellMaxHeight(cells, 800, DEFS)

  test('reserves each flex cell its own minHeight plus the rules between', () => {
    // The spot default rail: venue ladder, book, then the ticket.
    expect(
      cap(
        cell('ladder', 'venue-ladder'),
        cell('book', 'orderbook'),
        cell('ticket', 'trade-entry'),
      ),
    ).toBe(800 - 100 - 100 - 2 * RULE)
  })

  test('a lone fit cell beside one neighbour reserves only that neighbour', () => {
    // The prediction rail, where a 606px ticket used to leave the book at 0.
    expect(cap(cell('book', 'orderbook'), cell('ticket', 'trade-entry'))).toBe(
      800 - 100 - RULE,
    )
  })

  test('two fit cells split the room left over rather than each taking it', () => {
    expect(
      cap(
        cell('chart', 'chart'),
        cell('one', 'trade-entry'),
        cell('two', 'trade-entry'),
      ),
    ).toBe((800 - 200 - 2 * RULE) / 2)
  })
})

function board(...columns: Array<[number, Array<LayoutCell>]>): TerminalLayout {
  return {
    version: 1,
    columns: columns.map(([widthPercent, cells], i) => ({
      id: `col-${i}`,
      widthPercent,
      cells,
    })),
  }
}

describe('placeBoard', () => {
  const size = { w: 1200, h: 800 }
  const place = (layout: TerminalLayout, natural = new Map<string, number>()) =>
    placeBoard(layout, size, DEFS, natural)

  test('columns fill the width, one gap apart', () => {
    const { columns } = place(
      board([70, [cell('a', 'chart')]], [30, [cell('b', 'orderbook')]]),
    )
    expect(columns[1].x - (columns[0].x + columns[0].w)).toBe(COLUMN_GAP)
    expect(columns[1].x + columns[1].w).toBe(size.w)
  })

  test('a lone column gets the whole board', () => {
    // It used to shrink to its content and open as a strip on empty ground.
    const { columns, cells } = place(board([100, [cell('a', 'markets')]]))
    expect(columns[0]).toMatchObject({ x: 0, w: size.w, h: size.h })
    expect(cells[0].w).toBe(size.w - 2 * COLUMN_PAD)
  })

  test('cells fill the height, one rule apart', () => {
    const { cells } = place(
      board([100, [cell('a', 'chart'), cell('b', 'orderbook')]]),
    )
    expect(cells[1].y - (cells[0].y + cells[0].h)).toBe(RULE)
    expect(cells[1].y + cells[1].h).toBe(size.h - COLUMN_PAD)
  })

  test('a content-sized panel takes what it measured, and no more than fits', () => {
    const layout = board([
      100,
      [cell('book', 'orderbook'), cell('ticket', 'trade-entry')],
    ])
    const small = place(layout, new Map([['ticket-0', 300]])).cells[1]
    const large = place(layout, new Map([['ticket-0', 3000]])).cells
    expect(small.h).toBeGreaterThanOrEqual(300)
    expect(small.h).toBeLessThan(340)
    expect(large[0].h).toBe(DEFS.orderbook.minHeight!)
  })

  test('a strip keeps its line of words in a very short column', () => {
    const strip = { ...cell('risk', 'risk'), heightPercent: 1 }
    const { cells } = place(board([100, [cell('a', 'chart'), strip]]))
    expect(cells[1].h).toBe(20)
    expect(cells[1].y + cells[1].h).toBe(size.h - COLUMN_PAD)
  })
})

describe('placeNames', () => {
  const row = cell('row', 'chart', 'orderbook', 'markets')
  const letters = new Map([
    ['row-0', 40],
    ['row-1', 80],
    ['row-2', 60],
  ])

  test('names follow one another', () => {
    const { names } = placeNames(row, 600, letters)
    const placed = row.panes.map((pane) => names.get(pane.id)!)
    expect(placed.every((name) => !name.icon)).toBe(true)
    expect(placed[1].x).toBeGreaterThanOrEqual(placed[0].x + placed[0].w)
    expect(placed[2].x).toBeGreaterThanOrEqual(placed[1].x + placed[1].w)
  })

  test('with no room for words the ones that are not open become icons', () => {
    const { names } = placeNames(row, 190, letters)
    expect(names.get('row-0')!.icon).toBe(false)
    expect(names.get('row-1')!.icon).toBe(true)
    expect(names.get('row-2')!.icon).toBe(true)
  })

  test('a row full of websites ends before the button that opens another', () => {
    const many = cell('web', ...Array.from({ length: 9 }, () => 'web'))
    const long = new Map(many.panes.map((pane) => [pane.id, 173]))
    for (const width of [333, 480]) {
      for (const open of [0, 4, 8]) {
        const row = { ...many, activeTabIndex: open }
        const { names, width: end } = placeNames(row, width, long)
        expect(end).toBeLessThanOrEqual(width - ROW_ENDS - NEW_TAB)
        expect(names.get(`web-${open}`)!.icon).toBe(false)
      }
    }
  })

  test('one website in a narrow column gives up part of its name', () => {
    const { names } = placeNames(
      cell('one', 'web'),
      200,
      new Map([['one-0', 173]]),
    )
    expect(names.get('one-0')).toEqual({ x: 0, w: 114 - 2, icon: false })
  })

  test('a website is a tab even alone', () => {
    expect(headKind(cell('one', 'web'), DEFS)).toBe('tabs')
    expect(headKind(cell('one', 'markets'), DEFS)).toBe('name')
  })
})

/** Every layout the terminal can seed a board from, built-in or contributed. */
const SHIPPED: Array<{ name: string; layout: TerminalLayout }> = [
  ...BUILTIN_WORKSPACE_TEMPLATES.map((t: WorkspaceTemplate) => ({
    name: t.id,
    layout: t.layout,
  })),
  ...BOOTSTRAP_PLUGINS.flatMap(({ manifest }) =>
    (manifest.contributes?.workspaces ?? []).map((entry) => ({
      name: `${manifest.id}:${entry.id}`,
      layout: contributedToTemplate(entry, {
        pluginId: manifest.id,
        author: manifest.author,
        trusted: true,
      })!.layout,
    })),
  ),
]

describe('every shipped board', () => {
  test('there are some, so a broken import cannot pass this file', () => {
    expect(SHIPPED.length).toBeGreaterThan(20)
  })

  test.each(SHIPPED.map((s) => [s.name, s.layout] as const))(
    '%s spends exactly 100% of its width and of every column',
    (_name, layout) => {
      const width = layout.columns.reduce((a, c) => a + c.widthPercent, 0)
      expect(width).toBeCloseTo(100, 1)
      for (const column of layout.columns) {
        const height = column.cells.reduce((a, c) => a + c.heightPercent, 0)
        expect(height).toBeCloseTo(100, 1)
      }
    },
  )

  test.each(SHIPPED.map((s) => [s.name, s.layout] as const))(
    '%s gives no column less than a readable width',
    (_name, layout) => {
      // A floor, not a target: the ultrawide and 4K presets are the ones that
      // sit near it, and 12% of the screen they are built for is a real
      // column. What this catches is a laptop board sliced past the point
      // where a pane can draw anything, which is how a workspace ends up
      // reading as one usable column and a stack of slivers.
      for (const column of layout.columns) {
        expect(column.widthPercent).toBeGreaterThanOrEqual(12)
      }
    },
  )
})
