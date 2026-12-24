// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useSyncExternalStore } from 'react'

import type { ChartServiceHandle } from '@/lib/assistant-core/chart-service'
import { CHART_SERVICE_NAME } from '@/lib/assistant-core/chart-service'
import { useServiceRegistry } from '@/lib/service-registry-context'

/**
 * The chart on screen, for whatever is mounted above the board (the assistant,
 * the search). Null where there is none.
 */
export function useChartService(): ChartServiceHandle | null {
  const services = useServiceRegistry()
  const read = useCallback(
    () => services.get<ChartServiceHandle>(CHART_SERVICE_NAME),
    [services],
  )
  return useSyncExternalStore(
    (listener) => services.onChange(CHART_SERVICE_NAME, listener),
    read,
    read,
  )
}
