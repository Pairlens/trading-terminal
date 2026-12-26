// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The Fear & Greed index, read once for the card and for its own screen. */
import { useQuery } from '@tanstack/react-query'

import type { FearGreedResponse } from '@pairlens/shared/instrument-types'
import { appServerUrl, authFetch } from '@/lib/api'
import { fetchFearGreedWithFallback } from '@/lib/public-market-data'

/** The five moods, as the pane on the desktop splits them: up to, and called. */
export const MOODS = [
  { from: 0, to: 25, key: 'fearGreed.classification.extremeFear' },
  { from: 26, to: 45, key: 'fearGreed.classification.fear' },
  { from: 46, to: 55, key: 'fearGreed.classification.neutral' },
  { from: 56, to: 75, key: 'fearGreed.classification.greed' },
  { from: 76, to: 100, key: 'fearGreed.classification.extremeGreed' },
] as const

export function moodKey(value: number): string {
  return (MOODS.find((mood) => value <= mood.to) ?? MOODS[4]).key
}

export function useFearGreed() {
  return useQuery({
    queryKey: ['fear-greed'],
    queryFn: (): Promise<FearGreedResponse> =>
      fetchFearGreedWithFallback((path) => authFetch(`${appServerUrl}${path}`)),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    retry: 1,
  })
}
