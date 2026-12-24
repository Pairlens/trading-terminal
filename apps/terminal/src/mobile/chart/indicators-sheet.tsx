// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Indicators on the phone: the panel of the desktop chart, in a sheet.
 *
 * The same list, the same templates and the same stored indicators, so an EMA
 * added on a laptop is already here. Nothing is tried on while a finger passes
 * over it, because a finger does not pass over things.
 */
import { memo } from 'react'

import { useMobileFocus } from '../mobile-focus-context'
import { IndicatorsPanel } from '@/components/terminal/indicators/indicators-panel'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { useChartConfig } from '@/lib/chart-terminal-context'
import {
  formatChartPrice,
  formatPredictionChartPrice,
} from '@/lib/format-price'

export default memo(function MobileIndicators({
  open,
  onClose,
  onSetup,
}: {
  open: boolean
  onClose: () => void
  onSetup: (id: string) => void
}) {
  const { activeIndicators, chartRef, chartTimeframe } = useChartConfig()
  const { focusedPair, focusedVenue } = useMobileFocus()
  const isPrediction = useIsPredictionPair(focusedPair, focusedVenue)
  return (
    <IndicatorsPanel
      activeIndicators={activeIndicators}
      chartKey={`${focusedVenue}:${focusedPair}:${chartTimeframe}`}
      chartRef={chartRef}
      formatPrice={isPrediction ? formatPredictionChartPrice : formatChartPrice}
      onClose={onClose}
      onSetup={onSetup}
      open={open}
      phone
    />
  )
})
