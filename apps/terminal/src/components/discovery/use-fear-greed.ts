// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { usePluginFetch, usePluginQuery } from '@pairlens/plugin-sdk'
import type { FearGreedResponse } from '@pairlens/shared/instrument-types'

import { fetchFearGreedWithFallback } from '@/lib/public-market-data'

/** Fear and Greed with its past. One answer for every panel that shows it. */
export function useFearGreed() {
  const apiFetch = usePluginFetch()
  return usePluginQuery<FearGreedResponse>({
    queryKey: ['fear-greed'],
    queryFn: () => fetchFearGreedWithFallback(apiFetch),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    retry: 1,
  })
}
