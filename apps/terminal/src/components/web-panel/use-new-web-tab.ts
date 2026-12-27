// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'

import { isStandalone } from '@/lib/platform'
import { layoutId } from '@/lib/layout/utils'
import { useLayout } from '@/lib/layout/context'

type NewTab = (
  cellId: string,
  /** Without one it opens on the start page. */
  open?: { url: string; after: string },
) => void

/**
 * Another page in the same cell, on top of the others. Null in a browser,
 * which has nothing to open one with.
 */
export function useNewWebTab(): NewTab | null {
  const { layout, dispatch } = useLayout()
  return useMemo(() => {
    if (!isStandalone) return null
    return (cellId, open) => {
      for (const column of layout.columns) {
        const cell = column.cells.find((entry) => entry.id === cellId)
        if (!cell) continue
        const after = cell.panes.findIndex((pane) => pane.id === open?.after)
        dispatch({
          type: 'PLACE_PANE',
          pane: {
            id: layoutId(),
            type: 'web',
            ...(open && { overrides: { url: open.url } }),
          },
          target: {
            zone: 'tab',
            cellId,
            columnId: column.id,
            index: after === -1 ? cell.panes.length : after + 1,
          },
          ids: { cellId: layoutId(), columnId: layoutId() },
        })
        return
      }
    }
  }, [layout, dispatch])
}
