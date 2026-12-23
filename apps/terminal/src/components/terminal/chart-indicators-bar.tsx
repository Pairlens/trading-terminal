// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { Settings2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IndicatorSettingsDialog } from './indicator-settings-dialog'
import { hasEditableParams } from './indicator-params'
import type {
  ChartTopBarPayload,
  IndicatorInstance,
} from '@pairlens/fast-financial-charts/types'
import { getIndicatorDisplayLabel } from '@/lib/indicators/custom-indicator-definitions'
import { useOptionalChartActions } from '@/lib/chart-terminal-context'

function formatIndicatorLabel(ind: IndicatorInstance): string {
  // Built-in types display as their type code; custom types as their title.
  const label = getIndicatorDisplayLabel(ind.type)
  const period = ind.params?.period
  if (typeof period === 'number') return `${label} ${period}`
  return label
}

type ChartIndicatorsBarProps = {
  topbar: ChartTopBarPayload
  onRemoveIndicator: (id: string) => void
}

export function ChartIndicatorsBar({
  topbar,
  onRemoveIndicator,
}: ChartIndicatorsBarProps) {
  const { t } = useTranslation()
  const actions = useOptionalChartActions()
  const [settingsTarget, setSettingsTarget] =
    useState<IndicatorInstance | null>(null)

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {topbar.indicators.map((ind) => {
        const label = formatIndicatorLabel(ind)
        return (
          <span
            key={ind.id}
            className="group/ind flex h-6 items-center gap-1.5 text-xs font-medium"
          >
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: ind.color }}
            />
            {label}
            {/* The two actions appear over the chart, not in it: at rest this
                line is a legend. */}
            <span className="flex opacity-0 transition-opacity group-focus-within/ind:opacity-100 group-hover/ind:opacity-100 pointer-coarse:opacity-100">
              {actions !== null && hasEditableParams(ind.type) && (
                <button
                  type="button"
                  className="flex size-5 cursor-pointer items-center justify-center rounded-[6px] text-muted-foreground hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                  aria-label={t('indicators.settings.edit', {
                    type: getIndicatorDisplayLabel(ind.type),
                  })}
                  onClick={(e) => {
                    e.stopPropagation()
                    setSettingsTarget(ind)
                  }}
                >
                  <Settings2 className="size-3" />
                </button>
              )}
              <button
                type="button"
                className="flex size-5 cursor-pointer items-center justify-center rounded-[6px] text-muted-foreground hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                aria-label={t('indicators.settings.remove', { name: label })}
                onClick={(e) => {
                  e.stopPropagation()
                  onRemoveIndicator(ind.id)
                }}
              >
                <X className="size-3" />
              </button>
            </span>
          </span>
        )
      })}

      {actions !== null && (
        <IndicatorSettingsDialog
          target={settingsTarget}
          onOpenChange={(open) => {
            if (!open) setSettingsTarget(null)
          }}
          onApply={actions.updateIndicator}
        />
      )}
    </div>
  )
}
