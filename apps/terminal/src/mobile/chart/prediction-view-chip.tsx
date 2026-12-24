// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The odds of the whole field, or the candles of this one answer.
 *
 * Both words where there is room. On candles the timeframes need the row, so
 * only the way back to the odds is left at the end of it.
 */
import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { Percent } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { PRESS } from '../primitives/press'
import { haptic } from '@/lib/haptics'
import { track } from '@/lib/analytics-events'

export type PredictionChartView = 'odds' | 'candles'

export default memo(function PredictionViewChip({
  onChange,
  view,
}: {
  onChange: (view: PredictionChartView) => void
  view: PredictionChartView
}) {
  const { t } = useTranslation()

  const select = (next: PredictionChartView) => {
    if (next === view) return
    haptic('selection')
    onChange(next)
    track('mobile_prediction_chart_view', { view: next })
  }

  if (view === 'candles') {
    return (
      <button
        aria-label={t('mobile.predictions.chartViewOdds')}
        className="pl-press ml-1 flex size-11 flex-none items-center justify-center rounded-[12px] bg-card"
        onClick={() => select('odds')}
        type="button"
        {...PRESS}
      >
        <Percent aria-hidden className="size-[18px]" />
      </button>
    )
  }

  const pick = (id: PredictionChartView, label: string) => (
    <button
      aria-pressed={view === id}
      className={cn(
        'pl-press h-11 rounded-[12px] px-[13px] text-[15px] font-medium',
        view === id ? 'bg-raised' : 'text-muted-foreground',
      )}
      onClick={() => select(id)}
      type="button"
      {...PRESS}
    >
      {label}
    </button>
  )

  return (
    <div
      aria-label={t('mobile.predictions.chartView')}
      className="flex flex-none rounded-[14px] bg-card p-[3px]"
      role="group"
    >
      {pick('odds', t('mobile.predictions.chartViewOdds'))}
      {pick('candles', t('mobile.predictions.chartViewCandles'))}
    </div>
  )
})
