// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Market cap instead of price, at the end of the timeframes. One word that is
 * on or off, because the row has no room for both.
 */
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { PRESS } from '../primitives/press'
import { haptic } from '@/lib/haptics'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'

export function ChartValueChip() {
  const { t } = useTranslation()
  const { chartValue } = useChartConfig()
  const { setChartValue } = useChartActions()
  const inCap = chartValue === 'marketCap'
  return (
    <button
      aria-label={t('chart.value.marketCap')}
      aria-pressed={inCap}
      className={cn(
        'pl-press ml-1 h-11 flex-none rounded-[12px] px-3 text-[15px] font-medium',
        inCap ? 'bg-raised' : 'bg-card text-muted-foreground',
      )}
      onClick={() => {
        haptic('selection')
        setChartValue(inCap ? 'price' : 'marketCap')
      }}
      type="button"
      {...PRESS}
    >
      {t('chart.value.short')}
    </button>
  )
}
