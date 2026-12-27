// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Keeps the asset classes of Discovery ready to open.
 *
 * Two reasons to ask for one ahead of time: its turn in a round
 * (`warm-rounds.ts`), and a hand on its tab. This decides which are being asked
 * for right now; `discovery-warmers.tsx` does the asking, and loads on its own
 * so that Discovery opens without waiting for the code of six boards.
 *
 * Draws nothing. Somebody on a connection they asked to save on (`saveData`)
 * gets no rounds, only what they reach for.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import type { SectionWarmer } from './discovery-warmers'
import type {
  DiscoverySection,
  DiscoverySectionId,
} from '@/lib/layout/workspaces/discovery-sections'
import { preloadChunk, quietImport } from '@/lib/lazy-chunk'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import { loadLayout } from '@/lib/layout/persistence'
import { pairWorkspaceFor } from '@/lib/layout/workspaces/pair-workspace'
import { usePairlens } from '@/lib/pairlens-provider'
import { startWarmRounds } from '@/lib/warm-rounds'

function savesData(): boolean {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean }
  }
  return connection?.saveData === true
}

export function DiscoveryWarmer({
  sections,
  active,
  reached,
}: {
  sections: ReadonlyArray<DiscoverySection>
  active: DiscoverySectionId
  /** The tab somebody is reaching for, if any. */
  reached: DiscoverySectionId | null
}) {
  const { pluginsReady } = usePairlens()
  const registry = usePaneRegistry()
  const [Warmer, setWarmer] = useState<typeof SectionWarmer | null>(null)
  const [warming, setWarming] = useState<ReadonlyArray<DiscoverySectionId>>([])

  const latest = useRef({ sections, active, registry })
  latest.current = { sections, active, registry }

  const warm = useCallback((section: DiscoverySectionId) => {
    void quietImport(() => import('./discovery-warmers')).then((loaded) => {
      if (loaded) setWarmer(() => loaded.SectionWarmer)
    })
    setWarming((now) => (now.includes(section) ? now : [...now, section]))
  }, [])

  const done = useCallback((section: DiscoverySectionId) => {
    setWarming((now) => now.filter((id) => id !== section))
  }, [])

  useEffect(() => {
    if (!pluginsReady || savesData()) return
    return startWarmRounds({
      sections: () => latest.current.sections.map((section) => section.id),
      active: () => latest.current.active,
      hidden: () => document.hidden,
      warm,
      // Then the code of the board a click on any of these opens.
      onRoundEnd: () => {
        const { columns } = loadLayout(pairWorkspaceFor('spot'))
        for (const { panes } of columns.flatMap((column) => column.cells)) {
          for (const { type } of panes) {
            const component = latest.current.registry.getComponent(type)
            if (component) void preloadChunk(component)
          }
        }
      },
    })
  }, [pluginsReady, warm])

  useEffect(() => {
    if (pluginsReady && reached && reached !== latest.current.active) {
      warm(reached)
    }
  }, [pluginsReady, reached, warm])

  if (!Warmer) return null
  // The class on screen asks for itself.
  return warming
    .filter((section) => section !== active)
    .map((section) => (
      <Warmer
        key={section}
        section={section}
        soon={section === reached}
        onDone={done}
      />
    ))
}
