// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Put a ready-made board on screen, from wherever it was picked: the menu, a
 * link, or a panel that knows a better place for what you are after.
 */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { normalizeInstrumentClass } from '@pairlens/shared/market-ref'
import { useLayout } from './context'
import { boardFor } from './default-layout'
import { materializePerPaneChartPairs } from './multi-chart'
import { useOptionalWorkspaceVariables } from './workspace-variables-context'
import { useWorkspace } from './workspace-context'
import type { RoutePreset } from '@/lib/workspace-store/catalog'
import { useActivePair } from '@/lib/active-pair-context'
import { templateMenuLabel } from '@/lib/workspace-store/template-labels'

export function useApplyPreset(): (id: string, preset: RoutePreset) => void {
  const { t } = useTranslation()
  const { applyBoard } = useLayout()
  const { assetClass } = useWorkspace()
  const { activePair } = useActivePair()
  const hasVariableBar = useOptionalWorkspaceVariables() !== null

  return useCallback(
    (id, preset) => {
      const board = boardFor(preset)
      applyBoard(
        // What a chart's own variable means here: with a variable bar above
        // the board it stays a variable, and pinning the panel would take it
        // out of the bar's hands. Without one it becomes a pinned panel.
        hasVariableBar
          ? board
          : materializePerPaneChartPairs(
              board,
              preset.variables,
              activePair,
              normalizeInstrumentClass(assetClass),
            ),
        { id, name: templateMenuLabel(t, id, preset.label) },
      )
    },
    [activePair, applyBoard, assetClass, hasVariableBar, t],
  )
}
