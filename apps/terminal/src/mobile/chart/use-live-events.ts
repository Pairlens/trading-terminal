// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The chart's events, for a sheet or a button that is not drawn on it. */
import { useMemo } from 'react'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import { useChartConfig } from '@/lib/chart-terminal-context'

const nothing = () => {}

export function useLiveEvents(): ChartEvents {
  const { chartEpoch, chartRef } = useChartConfig()
  return useMemo(
    () => ({
      emit: nothing,
      subscribe: (listener) => chartRef.current?.subscribe(listener) ?? nothing,
    }),
    // Another chart has other events, and the ref does not say so.

    [chartEpoch, chartRef],
  )
}
