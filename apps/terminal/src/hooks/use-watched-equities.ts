// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The stock tickers on any watchlist, uppercase and sorted.
 *
 * Read by class rather than by symbol shape: a watchlist holds refs, and the
 * stocks arm is the one whose id IS the ticker, so nothing here has to parse a
 * pair key.
 */
import { useMemo } from 'react'

import {
  readWatchlistEntry,
  useWatchlistsStore,
} from '@/stores/watchlists-store'

export function useWatchedEquities(): Array<string> {
  const lists = useWatchlistsStore((s) => s.state.lists)
  return useMemo(() => {
    const symbols = new Set<string>()
    for (const list of lists) {
      for (const raw of list.symbols) {
        const ref = readWatchlistEntry(raw)
        if (ref.cls === 'stocks') symbols.add(ref.id.toUpperCase())
      }
    }
    return [...symbols].sort()
  }, [lists])
}
