// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** How the shared research screens get around on a phone. */
import { useMemo } from 'react'

import { useMobileActions } from '../mobile-focus-context'
import { useOpenOnChart } from '../screens/markets/list-frame'
import type { MobileOverlay } from '../mobile-focus-context'
import type { ResearchShell } from '@/components/research-page/shell'
import { askAssistant } from '@/stores/assistant-store'
import { useResearchQuestionStore } from '@/stores/research-question-store'

export function useMobileResearchShell(
  /** What an AI panel covers. */
  sheet: HTMLElement | null = null,
  /** The screen this is, when it is one. */
  overlay?: Extract<MobileOverlay, { kind: 'research' }>,
): ResearchShell {
  const { pushOverlay, closeOverlay, selectTab } = useMobileActions()
  const openOnChart = useOpenOnChart()
  return useMemo(
    () => ({
      phone: true,
      sheet,
      openChart: ({ market, id, cls }) => openOnChart(market, id, cls),
      open: (id) => {
        // A question that was asked is over: back does not return to it.
        const from = overlay?.asking ? overlay : undefined
        if (id !== null) pushOverlay({ kind: 'research', report: id }, from)
        else if (useResearchQuestionStore.getState().ask)
          pushOverlay({ kind: 'research', asking: true }, overlay)
        else if (overlay) closeOverlay(overlay)
        else pushOverlay({ kind: 'research' })
      },
      talk: (words) => {
        selectTab('copilot')
        askAssistant(words)
      },
    }),
    [sheet, overlay, pushOverlay, closeOverlay, selectTab, openOnChart],
  )
}
