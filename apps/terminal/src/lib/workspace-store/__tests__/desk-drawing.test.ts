// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { BUILTIN_WORKSPACE_TEMPLATES } from '../catalog'
import { drawDesk } from '../desk-drawing'
import type { TerminalLayout } from '@/lib/layout/types'

const CARD = { width: 300, height: 168 }

describe('a drawn desk', () => {
  test('fits its box and has one loud panel, for every desk we ship', () => {
    for (const { id, layout } of BUILTIN_WORKSPACE_TEMPLATES) {
      const panes = drawDesk(layout, CARD)
      expect(panes.length, id).toBe(
        layout.columns.reduce((sum, column) => sum + column.cells.length, 0),
      )
      expect(panes.filter((pane) => pane.loud).length, id).toBe(1)
      for (const pane of panes) {
        expect(pane.x + pane.width, id).toBeLessThanOrEqual(CARD.width + 0.2)
        expect(pane.y + pane.height, id).toBeLessThanOrEqual(CARD.height + 0.2)
        for (const mark of pane.marks) expect(mark.d, id).not.toContain('NaN')
      }
    }
  })

  test('is the same every time for the same desk', () => {
    const [{ id, layout }] = BUILTIN_WORKSPACE_TEMPLATES
    expect(drawDesk(layout, { ...CARD, seed: id })).toEqual(
      drawDesk(layout, { ...CARD, seed: id }),
    )
  })

  test('draws less for a layout that is broken, and does not throw', () => {
    // Shared desks are written by other people.
    const broken = [
      {},
      { columns: null },
      { columns: [{ cells: [] }] },
      { columns: [{ widthPercent: -4, cells: [{ panes: [] }] }] },
    ] as unknown as Array<TerminalLayout>
    for (const layout of broken) {
      for (const pane of drawDesk(layout, CARD)) {
        expect(Number.isFinite(pane.width)).toBe(true)
        expect(Number.isFinite(pane.height)).toBe(true)
      }
    }
  })
})
