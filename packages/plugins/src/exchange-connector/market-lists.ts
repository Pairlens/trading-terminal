// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What each exchange lists, as it lies on this device.
 *
 * Search, the size of a contract and the command line read it, some of them on
 * the way to the first screen. So nothing here may need code that runs an
 * exchange: `__tests__/what-ships.test.ts` holds that. Who writes it is
 * `kept-markets.ts`.
 */

/** A list older than this is asked for again. */
export const MARKETS_TTL_MS = 24 * 60 * 60 * 1000

/**
 * Where a list lies. The number goes up when its shape changes, so an old one
 * is passed over and not misread.
 */
export const spotMarketsCacheKey = (exchange: string): string =>
  `${exchange}:v2`

/** Apart from the coins: OKX has one name for both. */
export const futuresMarketsCacheKey = (exchange: string): string =>
  `${exchange}:swap:v1`

/**
 * The name is from the days when our exchanges came from ccxt, and stays: with another one every device
 * would begin without its lists. The number stays too, because going up waits
 * for every other tab to close.
 */
const DB_NAME = 'pairlens-ccxt'
const STORE_NAME = 'markets'

let database: Promise<IDBDatabase> | null = null
/** Where there is no IndexedDB: on the command line and in tests. */
const memory = new Map<string, unknown>()

function open(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return database
}

/** What lies there, or null. */
export async function readKept(key: string): Promise<unknown> {
  if (typeof indexedDB === 'undefined') return memory.get(key) ?? null
  try {
    const db = await open()
    return await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const request = tx.objectStore(STORE_NAME).get(key)
      request.onsuccess = () => resolve(request.result ?? null)
      request.onerror = () => reject(request.error)
    })
  } catch {
    return null
  }
}

/** Does its best: with no room, or in a private window, nothing is kept. */
export async function writeKept(key: string, value: unknown): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    memory.set(key, value)
    return
  }
  try {
    const db = await open()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(value, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // The next start asks the exchange again.
  }
}

/** Every exchange with coins that comes with the app. */
export const SPOT_VENUES: ReadonlyArray<string> = [
  'binance',
  'bitfinex',
  'bitget',
  'bitvavo',
  'bybit',
  'coinbase',
  'cryptocom',
  'gate',
  'htx',
  'kraken',
  'kucoin',
  'mexc',
  'okx',
  'upbit',
]

/** And with futures: where its list lies, and what the app calls it. */
export const FUTURES_VENUES: ReadonlyArray<{
  exchangeId: string
  marketId: string
}> = [
  { exchangeId: 'binance-futures', marketId: 'binance-futures' },
  { exchangeId: 'bybit-futures', marketId: 'bybit-futures' },
  { exchangeId: 'okx', marketId: 'okx-futures' },
  { exchangeId: 'kucoin-futures', marketId: 'kucoin-futures' },
  { exchangeId: 'kraken-futures', marketId: 'kraken-futures' },
  { exchangeId: 'hyperliquid', marketId: 'hyperliquid' },
]

export type VenueListingRow = {
  /** `BTC-USDT` */
  symbol: string
  base: string
  quote: string
  /** What the exchange itself calls it. */
  marketId: string
}

export type FuturesListingRow = VenueListingRow & {
  /** `BTC-USDT-USDT`, with what it is settled in. */
  symbol: string
  settle: string
  /** How many coins one contract is, where the exchange says so. */
  contractSize?: number
}

type Listings<TRow> = {
  /** What the app calls the exchange. */
  venue: string
  /** When its list was written down. */
  savedAt: number
  listings: Array<TRow>
}
export type CachedVenueListings = Listings<VenueListingRow>
export type CachedFuturesListings = Listings<FuturesListingRow>

/** One market in a list. More lies there, for whoever trades it. */
type Row = {
  id: string
  base?: string
  quote?: string
  settle?: string
  contractSize?: number
  active?: boolean
}

async function listed<TRow>(
  key: string,
  venue: string,
  read: (row: Row) => TRow | null,
): Promise<Array<Listings<TRow>>> {
  const kept = (await readKept(key)) as {
    savedAt?: number
    markets?: Array<Row>
  } | null
  if (!Array.isArray(kept?.markets) || kept.markets.length === 0) return []
  const listings = kept.markets.flatMap((row) =>
    row.active === false ? [] : (read(row) ?? []),
  )
  return [{ venue, savedAt: kept.savedAt ?? 0, listings }]
}

/**
 * The pairs of these exchanges. Asks nobody. One whose list is not here is
 * missing in the answer, which means that we do not know and not that it has
 * none.
 */
export async function readCachedVenueListings(
  venues: ReadonlyArray<string> = SPOT_VENUES,
): Promise<Array<CachedVenueListings>> {
  const all = venues.map((venue) =>
    listed(spotMarketsCacheKey(venue), venue, ({ id, base, quote }) =>
      base && quote
        ? { symbol: `${base}-${quote}`, base, quote, marketId: id }
        : null,
    ),
  )
  return (await Promise.all(all)).flat()
}

/** The same for perpetuals. */
export async function readCachedFuturesListings(
  venues: typeof FUTURES_VENUES = FUTURES_VENUES,
): Promise<Array<CachedFuturesListings>> {
  const all = venues.map(({ exchangeId, marketId }) =>
    listed(
      futuresMarketsCacheKey(exchangeId),
      marketId,
      ({ id, base, quote, settle, contractSize }) =>
        base && quote && settle
          ? {
              symbol: `${base}-${quote}-${settle}`,
              base,
              quote,
              settle,
              marketId: id,
              ...(typeof contractSize === 'number' ? { contractSize } : {}),
            }
          : null,
    ),
  )
  return (await Promise.all(all)).flat()
}
