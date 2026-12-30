// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Where the futures runtime keeps what an exchange lists. */

import { readKept, writeKept } from '../exchange-connector/market-lists'
import type { CcxtFuturesMarketSeed } from './futures-types'

export type CachedFuturesMarkets = {
  savedAt: number
  markets: Array<CcxtFuturesMarketSeed>
}

export type FuturesMarketsStorage = {
  get: (key: string) => Promise<CachedFuturesMarkets | null>
  set: (key: string, value: CachedFuturesMarkets) => Promise<void>
}

/** In-memory fallback — tests and any environment without IndexedDB. */
export function memoryFuturesMarketsStorage(): FuturesMarketsStorage {
  const map = new Map<string, CachedFuturesMarkets>()
  return {
    get: async (key) => map.get(key) ?? null,
    set: async (key, value) => {
      map.set(key, value)
    },
  }
}

/**
 * The shared `pairlens-ccxt` IndexedDB store, through the generic KV the spot
 * module already exposes. Same database, same object store, its own key
 * namespace — a second database would mean a second upgrade transaction to
 * block on in a multi-tab app, for no isolation that the key does not already
 * provide. Degrades to an in-memory map with no IndexedDB, which is what makes
 * this the CLI's storage too.
 */
export function defaultFuturesMarketsStorage(): FuturesMarketsStorage {
  return {
    get: async (key) => {
      const value = await readKept(key)
      return isCachedFuturesMarkets(value) ? value : null
    },
    set: async (key, value) => {
      await writeKept(key, value)
    },
  }
}

function isCachedFuturesMarkets(value: unknown): value is CachedFuturesMarkets {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record['savedAt'] === 'number' && Array.isArray(record['markets'])
  )
}
