// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What somebody arranged on a board: which panels, where, how big and what
 * they are pinned to. Which tab is in front is left out. Looking at a tab is
 * not arranging a board, and it must not send this device's board over the
 * one somebody did arrange on another.
 */
import { PANE_VIEW_SLOT } from './types'
import type { TerminalLayout } from './types'
import { printOf } from '@/lib/value-print'

export function arrangementOf(layout: TerminalLayout): unknown {
  return {
    ...layout,
    columns: layout.columns.map((column) => ({
      ...column,
      cells: column.cells.map(({ activeTabIndex: _, ...cell }) => ({
        ...cell,
        panes: cell.panes.map((pane) => {
          const { [PANE_VIEW_SLOT]: _view, ...overrides } = pane.overrides ?? {}
          return Object.keys(overrides).length > 0
            ? { ...pane, overrides }
            : { ...pane, overrides: undefined }
        }),
      })),
    })),
  }
}

export function isSameArrangement(
  a: TerminalLayout,
  b: TerminalLayout,
): boolean {
  return printOf(arrangementOf(a)) === printOf(arrangementOf(b))
}
