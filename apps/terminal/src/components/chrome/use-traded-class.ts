// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useRouterState } from '@tanstack/react-router'
import {
  normalizeInstrumentClass,
  parseMarketRefPath,
} from '@pairlens/shared/market-ref'

import type { InstrumentClass } from '@pairlens/shared/market-ref'
import { useRecentPairs } from '@/lib/recent-tickers'

/**
 * The class the rail speaks in: what you are trading on a chart, the section
 * you are browsing on Discovery, and the last thing you traded anywhere else.
 */
export function useTradedClass(): InstrumentClass {
  const [recentPairs] = useRecentPairs()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const section = useRouterState({
    select: (s) => (s.location.search as { section?: string }).section,
  })
  return (
    parseMarketRefPath(pathname)?.cls ??
    (pathname === '/' && section ? normalizeInstrumentClass(section) : null) ??
    recentPairs.at(0)?.cls ??
    'spot'
  )
}
