// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the pages have to do with the board they are on. Renders nothing.
 *
 * A panel behind another tab is not mounted, so nobody in it can tell whether
 * it was closed or only covered. The board knows: a page ends when its panel
 * is off the board, and comes back with "Undo".
 */
import { useEffect, useRef } from 'react'

import { useNewWebTab } from './use-new-web-tab'
import type { TerminalLayout } from '@/lib/layout/types'
import { findPane } from '@/lib/layout/moves'
import { isStandalone } from '@/lib/platform'
import { useLayout } from '@/lib/layout/context'
import { useWebPages, webPages } from '@/lib/web-panel/pages'

export function WebPanesOfBoard() {
  return isStandalone ? <Watcher /> : null
}

const webPanes = (layout: TerminalLayout) =>
  layout.columns.flatMap((column) =>
    column.cells.flatMap((cell) =>
      cell.panes.filter((pane) => pane.type === 'web').map((pane) => pane.id),
    ),
  )

function Watcher() {
  const { layout, dispatch } = useLayout()
  const openTab = useNewWebTab()

  // One board for as long as this is mounted. Another board is another one of
  // these, so going there closes nothing.
  const ids = webPanes(layout).join()
  const before = useRef('')
  useEffect(() => {
    const now = new Set(ids.split(',').filter(Boolean))
    const was = new Set(before.current.split(',').filter(Boolean))
    before.current = ids
    for (const id of was) if (!now.has(id)) webPages.closed(id)
    for (const id of now) if (!was.has(id)) webPages.reopened(id)
  }, [ids])

  // Links that want a tab of their own.
  const tabs = useWebPages((state) => state.tabs)
  useEffect(() => {
    const tab = tabs.find(({ from }) => findPane(layout, from))
    if (!tab) return
    useWebPages.setState((state) => ({
      tabs: state.tabs.filter((entry) => entry !== tab),
    }))
    const place = findPane(layout, tab.from)
    if (place) openTab?.(place.cell.id, { url: tab.url, after: tab.from })
  }, [tabs, layout, openTab])

  // "Back to the board" from the corner: the panel may be behind another tab.
  const wanted = useWebPages((state) => state.wanted)
  useEffect(() => {
    const place = wanted ? findPane(layout, wanted) : null
    if (!place) return
    useWebPages.setState({ wanted: null })
    dispatch({
      type: 'SET_ACTIVE_TAB',
      cellId: place.cell.id,
      tabIndex: place.index,
    })
  }, [wanted, layout, dispatch])

  return null
}
