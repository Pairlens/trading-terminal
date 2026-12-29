// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'

import type { ChartText } from '@/lib/market-cap/chart-text'
import { useOptionalChartConfig } from '@/lib/chart-terminal-context'
import { chartText } from '@/lib/market-cap/chart-text'

/**
 * How the chart above writes its numbers: in cents, in price or in market cap.
 * The same object until that changes, so it is safe in a memo and in a prop.
 */
export function useChartText(prediction: boolean): ChartText {
  const config = useOptionalChartConfig()
  const cap = config?.chartValue === 'marketCap' ? config.capScale : null
  return useMemo(() => chartText({ prediction, cap }), [prediction, cap])
}
