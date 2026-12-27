// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which panels of a board only work in the desktop app. One answer for the
 * Workspaces menu, which leaves such a board out in a browser, and for the
 * store, which keeps it and says so.
 */
import { useMemo } from 'react'

import { usePaneRegistry } from './pane-registry'
import type { PaneDefinition, TerminalLayout } from './types'
import { isStandalone } from '@/lib/platform'

export const paneTypesOf = (layout: TerminalLayout): Array<string> =>
  layout.columns.flatMap((column) =>
    column.cells.flatMap((cell) => cell.panes.map((pane) => pane.type)),
  )

export function desktopPanels(
  layout: TerminalLayout,
  defs: Record<string, PaneDefinition>,
): Array<string> {
  return [...new Set(paneTypesOf(layout))].filter(
    (type) => type in defs && defs[type].requiresDesktop,
  )
}

/** The panels of this board that stay empty here. None in the desktop app. */
export function useMissingInBrowser(layout: TerminalLayout): Array<string> {
  const defs = usePaneRegistry().getDefinitions()
  return useMemo(
    () => (isStandalone ? [] : desktopPanels(layout, defs)),
    [layout, defs],
  )
}
