// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What every ready-made board has to hold to, the terminal's own and the ones
 * the asset-class plugins bring. A board is there for a way of trading: the
 * set this one replaced had the same chart, book and ticket a dozen times over
 * in other proportions, and only spot had anything to say to an ultrawide.
 */
import { describe, expect, test } from 'bun:test'

import {
  ASSET_CLASS_META,
  BUILTIN_WORKSPACE_TEMPLATES,
  SCREEN_SIZE_META,
  TRADER_TYPE_META,
} from '../catalog'
import type { TerminalLayout } from '@/lib/layout/types'
import { BOOTSTRAP_PLUGINS } from '@/lib/plugins/bootstrap-bundle'
import { paneTypesOf } from '@/lib/layout/desktop-panels'

const BOARDS = [
  ...BUILTIN_WORKSPACE_TEMPLATES,
  ...BOOTSTRAP_PLUGINS.flatMap(
    ({ manifest }) => manifest.contributes?.workspaces ?? [],
  ),
] as Array<(typeof BUILTIN_WORKSPACE_TEMPLATES)[number]>

const PANELS = new Map(
  BOOTSTRAP_PLUGINS.flatMap(
    ({ manifest }) => manifest.contributes?.panels ?? [],
  ).map((panel) => [panel.id, panel]),
)

const arrangements = (
  board: (typeof BOARDS)[number],
): Array<[string, TerminalLayout]> => [
  [board.id, board.layout],
  ...(board.wide
    ? ([[`${board.id} (wide)`, board.wide]] as Array<[string, TerminalLayout]>)
    : []),
]
const ALL = BOARDS.flatMap(arrangements)

const sum = (parts: Array<number>) => parts.reduce((a, b) => a + b, 0)

describe('every ready-made board', () => {
  test('fills the window exactly, in both directions', () => {
    for (const [name, layout] of ALL) {
      expect(sum(layout.columns.map((c) => c.widthPercent)), name).toBeCloseTo(
        100,
      )
      for (const column of layout.columns) {
        expect(sum(column.cells.map((c) => c.heightPercent)), name).toBeCloseTo(
          100,
        )
      }
    }
  })

  test('is made of panels that exist, each with an id of its own', () => {
    for (const [name, layout] of ALL) {
      const unknown = paneTypesOf(layout).filter((type) => !PANELS.has(type))
      expect(unknown, name).toEqual([])
      const ids = layout.columns.flatMap((c) =>
        c.cells.flatMap((cell) => cell.panes.map((pane) => pane.id)),
      )
      expect(new Set(ids).size, name).toBe(ids.length)
    }
  })

  test('is not another one in other proportions', () => {
    // The panels that are in sight, column by column. Two boards that agree on
    // this are one board.
    const seen = new Map<string, string>()
    for (const { id, layout } of BOARDS) {
      const shape = JSON.stringify(
        layout.columns.map((column) =>
          column.cells.map((cell) => {
            const pane = cell.panes[cell.activeTabIndex]
            return [pane.type, pane.overrides, pane.bindings]
          }),
        ),
      )
      expect(seen.get(shape), `${id} looks like it`).toBeUndefined()
      seen.set(shape, id)
    }
  })

  test('has an ultrawide arrangement with more in it, never less', () => {
    for (const { id, layout, wide } of BOARDS) {
      // Nothing but charts reads the same at any width: there is only more of
      // each one.
      if (paneTypesOf(layout).every((type) => type === 'chart')) continue
      expect(wide, id).toBeDefined()
      const there = new Set(paneTypesOf(wide!))
      // The strip along a column has room to be the panel it stands for.
      if (there.has('risk-controls')) there.add('risk')
      const lost = paneTypesOf(layout).filter((type) => !there.has(type))
      expect(lost, id).toEqual([])
      // The menu decides by the ordinary arrangement whether a board works in
      // a browser, so the wide one may not bring a panel that does not.
      const desktop = [...there].filter((t) => PANELS.get(t)?.requiresDesktop)
      expect(
        desktop.filter((type) => !paneTypesOf(layout).includes(type)),
        id,
      ).toEqual([])
    }
  })

  test('is filed under words the store knows', () => {
    for (const { id, facets } of BOARDS) {
      expect(facets.traderTypes.length, id).toBeGreaterThan(0)
      for (const type of facets.traderTypes) {
        expect(type in TRADER_TYPE_META, `${id}: ${type}`).toBe(true)
      }
      for (const cls of facets.assetClasses) {
        expect(cls in ASSET_CLASS_META, `${id}: ${cls}`).toBe(true)
      }
      for (const size of facets.screenSizes) {
        expect(size in SCREEN_SIZE_META, `${id}: ${size}`).toBe(true)
      }
    }
  })
})
