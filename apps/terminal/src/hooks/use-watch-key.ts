// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Putting something on the watchlist in hand with one key, and off again. */
import { formatInstrumentRef } from '@pairlens/shared/market-ref'
import type { InstrumentRef } from '@pairlens/shared/market-ref'

import {
  readWatchlistEntry,
  useWatchlistsStore,
} from '@/stores/watchlists-store'

export function useWatchKey(target: InstrumentRef): {
  toggle: () => void
  watched: boolean
} {
  const key = formatInstrumentRef(target)
  const watched = useWatchlistsStore((store) => store.watchedRefs.has(key))
  return {
    watched,
    toggle: () => {
      const { addToWatchlist, openAddDialog, removeFromWatchlist, state } =
        useWatchlistsStore.getState()
      const on = state.lists.filter((list) =>
        list.symbols.some(
          (entry) => formatInstrumentRef(readWatchlistEntry(entry)) === key,
        ),
      )
      if (on.length === 0) addToWatchlist(target, [state.activeListId])
      else if (on.length === 1) removeFromWatchlist(target, on[0].id)
      // On several lists there is a choice to make, and a key must not make it.
      else openAddDialog(target)
    },
  }
}
