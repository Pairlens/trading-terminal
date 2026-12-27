// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type { PaneInstance } from '@/lib/layout/types'
import type { TabFace } from '@/lib/web-panel/face'
import { faceOf } from '@/lib/web-panel/face'
import { isStandalone } from '@/lib/platform'
import { useWebMemory } from '@/stores/web-memory-store'
import { useWebPages } from '@/lib/web-panel/pages'

const NONE: ReadonlyMap<string, TabFace> = new Map()

/** The names of the web panels in a list of panels, by panel. */
export function useTabFaces(
  panes: ReadonlyArray<PaneInstance>,
): ReadonlyMap<string, TabFace> {
  const { t } = useTranslation()
  const web = panes.filter((pane) => pane.type === 'web')
  // As one string, so the board hears about a new name and not about a page
  // that was scrolled.
  const live = useWebPages((state) =>
    told(web, (id) => (state.pages[id]?.fake ? undefined : state.pages[id])),
  )
  const last = useWebMemory((state) => told(web, (id) => state.last[id]))
  const asked = web.map((pane) => JSON.stringify(pane.overrides ?? {})).join()
  const empty = t('webPane.newPage')

  return useMemo(() => {
    if (!isStandalone || web.length === 0) return NONE
    const now = JSON.parse(live) as Array<On | null>
    const before = JSON.parse(last) as Array<On | null>
    return new Map(
      web.map((pane, i) => [
        pane.id,
        faceOf(pane.overrides, now[i] ?? before[i] ?? undefined) ?? {
          name: empty,
          url: '',
          icon: '',
        },
      ]),
    )
    // `web` is a new list on every render; `asked` is what is in it.
  }, [live, last, asked, empty])
}

type On = { url: string; title: string; icon: string }

const told = (
  panes: ReadonlyArray<PaneInstance>,
  pageOf: (id: string) => On | undefined,
) =>
  JSON.stringify(
    panes.map(({ id }) => {
      const page = pageOf(id)
      // A page that is still loading has no title of its own yet.
      return page?.title
        ? { url: page.url, title: page.title, icon: page.icon }
        : null
    }),
  )
