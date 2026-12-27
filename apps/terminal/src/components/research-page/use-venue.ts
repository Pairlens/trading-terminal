// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { ResearchAsk } from '@/lib/research/ask'
import { useAvailableMarkets } from '@/hooks/use-available-markets'

/**
 * Where the prices of a report are from, by the name of the exchange. For a
 * company that is no more than a detail.
 */
export function useVenue({ about }: ResearchAsk): string | undefined {
  const { markets } = useAvailableMarkets()
  return about.kind === 'one' && about.ref.cls !== 'stocks'
    ? markets.find(({ value }) => value === about.ref.market)?.label
    : undefined
}
