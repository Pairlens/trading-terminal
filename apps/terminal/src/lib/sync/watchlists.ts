// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The watchlists of an account. One entry per list, under the switch for
 * settings and preferences. Which list is open stays with the device.
 *
 * Every device starts with the same few lists. One nobody touched is not in
 * the document, or a new device would bring back what was taken out of it
 * elsewhere. One that was deleted is, or the new device would keep it.
 */
import {
  DEFAULT_WATCHLIST_ID,
  persistenceStorageKey,
} from '@pairlens/persistence'
import { formatInstrumentRef } from '@pairlens/shared/market-ref'
import { documentRow, isObject } from './document-row'
import type { Watchlist, WatchlistsState } from '@pairlens/persistence'

import type { AccountCopy } from './account-copy'
import type { Items } from './two-sides'
import {
  WATCHLISTS_KEY,
  firstWatchlists,
  readWatchlistEntry,
  useWatchlistsStore,
} from '@/stores/watchlists-store'
import { printOf } from '@/lib/value-print'

const LIST = 'list:'
const DELETED = 'deleted:'

const isReadable = (name: string, value: unknown): boolean => {
  if (name.startsWith(DELETED)) return value === true
  return (
    name.startsWith(LIST) &&
    isObject(value) &&
    value.id === name.slice(LIST.length) &&
    typeof value.name === 'string' &&
    Array.isArray(value.symbols) &&
    value.symbols.every((symbol) => typeof symbol === 'string')
  )
}

const isUntouched = (list: Watchlist): boolean =>
  firstWatchlists().some((first) => printOf(first) === printOf(list))

/**
 * The lists on this device, or null while its store is not there yet. As they
 * are saved: another window may have changed them a moment ago.
 */
function listsOf(userId: string): Array<Watchlist> | null {
  const { loaded, _userId } = useWatchlistsStore.getState()
  if (!loaded || _userId !== userId) return null
  const key = persistenceStorageKey(`watchlists:${userId}`)
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Pick<
      WatchlistsState,
      'lists'
    > | null
    return saved?.lists ?? null
  } catch {
    return null
  }
}

/** The same thing can be written in two ways, see `readWatchlistEntry`. */
const refOf = (symbol: string): string =>
  formatInstrumentRef(readWatchlistEntry(symbol))

export const watchlistsCopy: AccountCopy = {
  name: 'watchlists',
  domain: 'preferences',
  owns: (key) => key === WATCHLISTS_KEY,

  readHere: (seen, userId) => {
    const lists = listsOf(userId)
    if (lists === null) return null
    const items: Items = {}
    for (const list of lists) {
      const name = `${LIST}${list.id}`
      if (name in seen || !isUntouched(list)) items[name] = list
    }
    for (const { id } of firstWatchlists()) {
      // Favorites cannot be deleted.
      if (id === DEFAULT_WATCHLIST_ID) continue
      if (!lists.some((list) => list.id === id)) items[`${DELETED}${id}`] = true
    }
    return items
  },

  writeHere: (changes, userId) => {
    const lists = listsOf(userId)
    if (lists === null) return false
    const left = new Map(Object.entries(changes))
    const next = lists.flatMap((list) => {
      const name = `${LIST}${list.id}`
      const isDeleted = left.get(`${DELETED}${list.id}`) === true
      if (!left.has(name)) return isDeleted && isUntouched(list) ? [] : [list]
      const change = left.get(name) as Watchlist | undefined
      left.delete(name)
      return change === undefined ? [] : [change]
    })
    for (const [name, list] of left) {
      if (name.startsWith(LIST) && list !== undefined) {
        next.push(list as Watchlist)
      }
    }
    return useWatchlistsStore.getState().takeFromAccount(next)
  },

  // 0.12 never sent them, so there is no `loadOld`.
  ...documentRow('watchlists', isReadable),

  // Nothing somebody watches is dropped to make room for something else.
  decide: (_name, here, there) => {
    const [mine, theirs] = [here, there] as Array<Watchlist>
    const has = new Set(theirs.symbols.map(refOf))
    const added = mine.symbols.filter((symbol) => !has.has(refOf(symbol)))
    return {
      both: { ...theirs, symbols: [...theirs.symbols, ...added] },
    }
  },
}
