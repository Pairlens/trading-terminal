// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { lookupToken } from '@pairlens/market-engine/token-directory'
import { isProviderThrottledError } from '@pairlens/market-engine/errors'
import {
  bestPool,
  coinOfPair,
  legOf,
  sameSymbol,
} from '@pairlens/market-engine/pool-leg'
import { geckoFetch as fetch } from './rate-limiter'
import { numberOrNull, poolLegs } from './raw-pool'
import type { PoolLeg, PoolToken } from '@pairlens/market-engine/pool-leg'
import type { RawPoolRelationships } from './raw-pool'

const API_BASE = 'https://api.geckoterminal.com/api/v2'

type PoolInfo = {
  id: string
  address: string
  network: string
  dexName: string
  volume24h: number
  /** Which of the pool's two coins the pair's price is. */
  leg: PoolLeg
}

/**
 * Map a Pairlens market id to a GeckoTerminal network slug. GeckoTerminal
 * uses its own slugs for some chains (eth, polygon_pos, avax).
 */
const MARKET_NETWORKS: Record<string, string> = {
  jupiter: 'solana',
  solana: 'solana',
  ethereum: 'eth',
  base: 'base',
  arbitrum: 'arbitrum',
  bsc: 'bsc',
  polygon: 'polygon_pos',
  optimism: 'optimism',
  avalanche: 'avax',
}

export function networkForMarket(market: string | undefined): string {
  return (market && MARKET_NETWORKS[market]) ?? 'solana'
}

/**
 * The network to read a PRICE from, for candles and tickers.
 *
 * This provider declares every market, so the plugin manager also walks here
 * when an exchange's own connector fails. Its pools say nothing about that
 * exchange. Read as Solana, "BTC-USDT on Binance" came back as the deepest
 * Solana pool with a matching name: 62,242 while Bitcoin traded at 49,397, and
 * bots, alerts and the assistant read the same answer. So it refuses, and the
 * exchange's own error is what the caller gets.
 */
export function priceNetworkForMarket(market: string | undefined): string {
  if (market && !Object.hasOwn(MARKET_NETWORKS, market)) {
    throw new Error(
      `GeckoTerminal has no prices for '${market}', it is not a chain`,
    )
  }
  return networkForMarket(market)
}

/**
 * The shared token directory is keyed by Pairlens network names (which match
 * DexPaprika slugs); map GeckoTerminal slugs back for lookups.
 */
const DIRECTORY_NETWORKS: Record<string, string> = {
  eth: 'ethereum',
  polygon_pos: 'polygon',
  avax: 'avalanche',
}

function directoryNetwork(geckoNetwork: string): string {
  return DIRECTORY_NETWORKS[geckoNetwork] ?? geckoNetwork
}

const poolCache = new Map<string, { pool: PoolInfo; ts: number }>()
const CACHE_TTL = 60 * 60 * 1000 // 1 hour

/**
 * Lookups already on their way. A board opens with the chart, the pool state,
 * the swap tape and the day's candles all asking for the same pair's pool in
 * the same second, and four requests out of a budget of thirty a minute, spaced
 * over a second apart, is what made the last panel wait.
 */
const lookups = new Map<string, Promise<PoolInfo | null>>()

type RawPool = {
  id: string
  attributes: {
    address: string
    name: string
    volume_usd: { h24: string }
    reserve_in_usd?: string | null
  }
  relationships?: RawPoolRelationships & {
    dex?: { data?: { id?: string } }
  }
}

/** The coin a pair is about: the token it was pinned to, or else its symbol. */
export function pairCoin(pair: string, network: string): PoolToken {
  const [base = ''] = pair.split('-')
  return coinOfPair(pair, lookupToken(directoryNetwork(network), base)?.address)
}

/**
 * The pool to read a pair from, out of the ones a list came back with.
 *
 * Only pools that hold the coin count, whichever way round they name it. Of
 * those, the one with the most real trade in the currency asked for, else the
 * one with the most of all: see `bestPool`.
 *
 * `listedFor` is the coin whose own list this is. A row there that does not say
 * what its coins are still holds it, first as far as anybody knows.
 */
function pickPool(
  pools: Array<RawPool>,
  coin: PoolToken,
  quote: string,
  network: string,
  listedFor = false,
): PoolInfo | null {
  const holding = pools.flatMap((raw) => {
    const legs = poolLegs(raw.attributes.name, network, raw.relationships)
    const unsaid = listedFor && !legs.base.address && !legs.quote.address
    const leg = legOf(coin, legs) ?? (unsaid ? 'base' : null)
    if (!leg) return []
    const other = leg === 'base' ? legs.quote : legs.base
    const volume = parseFloat(raw.attributes.volume_usd.h24) || 0
    return [{ raw, leg, volume, quoted: sameSymbol(other.symbol, quote) }]
  })
  const best = bestPool(holding, ({ raw, volume, quoted }) => ({
    volumeUsd: volume,
    reserveUsd: numberOrNull(raw.attributes.reserve_in_usd),
    quoted,
  }))
  if (!best) return null
  return {
    id: best.raw.id,
    address: best.raw.attributes.address,
    network,
    dexName: best.raw.relationships?.dex?.data?.id ?? '',
    volume24h: best.volume,
    leg: best.leg,
  }
}

async function resolvePoolByTokenAddress(
  coin: PoolToken & { address: string },
  quote: string,
  network: string,
): Promise<PoolInfo | null> {
  try {
    const res = await fetch(
      `${API_BASE}/networks/${network}/tokens/${coin.address}/pools?sort=h24_volume_usd_desc&page=1`,
    )
    if (!res.ok) return null
    const json = (await res.json()) as { data?: Array<RawPool> }
    return pickPool(json.data ?? [], coin, quote, network, true)
  } catch (err) {
    if (isProviderThrottledError(err)) throw err
    return null
  }
}

/**
 * Resolve a trading pair (e.g. "SOL-USDC", or "<address>-USDC" for memecoins)
 * to the most liquid GeckoTerminal pool on the given network (GeckoTerminal
 * slug, see networkForMarket). Caches results for 1 hour.
 *
 * Every price this provider serves for the pool is about its FIRST coin, which
 * is often not the pair's. `leg` says which one is, and a price read without it
 * is the price of something else.
 *
 * null means the provider answered and there is no pool. A throttle THROWS:
 * this resolver sits in front of every other read, so swallowing a 429 here
 * would tell the pool panes "no pool on this chain" and the chart "this venue
 * does not list the pair", for the whole minute the limit lasts.
 */
export async function resolvePool(
  pair: string,
  network = 'solana',
): Promise<PoolInfo | null> {
  const cacheKey = `${network}:${pair}`
  const cached = poolCache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.pool

  const going = lookups.get(cacheKey)
  if (going) return going
  const lookup = lookUpPool(pair, network, cacheKey).finally(() => {
    if (lookups.get(cacheKey) === lookup) lookups.delete(cacheKey)
  })
  lookups.set(cacheKey, lookup)
  return lookup
}

async function lookUpPool(
  pair: string,
  network: string,
  cacheKey: string,
): Promise<PoolInfo | null> {
  const [base, quote] = pair.split('-')
  if (!base || !quote) return null

  try {
    // Address-pinned path (memecoins): the base is an address, or a DEX
    // connector pinned the exact token the user selected — resolve pools for
    // that address so the chart follows the token being traded.
    const coin = pairCoin(pair, network)
    if (coin.address) {
      const pool = await resolvePoolByTokenAddress(
        { ...coin, address: coin.address },
        quote,
        network,
      )
      if (pool) {
        poolCache.set(cacheKey, { pool, ts: Date.now() })
        return pool
      }
      return null
    }

    // Symbol path: search pools by pair text.
    const res = await fetch(
      `${API_BASE}/search/pools?query=${encodeURIComponent(`${base} ${quote}`)}&network=${network}&page=1`,
    )
    if (!res.ok) return null

    const json = (await res.json()) as { data?: Array<RawPool> }
    const candidates = (json.data ?? []).filter((p) =>
      p.id.startsWith(`${network}_`),
    )
    const pool = pickPool(candidates, coin, quote, network)
    if (pool) poolCache.set(cacheKey, { pool, ts: Date.now() })
    return pool
  } catch (err) {
    if (isProviderThrottledError(err)) throw err
    return null
  }
}

/**
 * Record a pool a caller already knew, so the next reader of the same pair
 * does not spend a request re-deriving it.
 *
 * Only ever called with an address that just answered successfully, which is
 * what makes it safe to treat as resolved. The point is not only the saved
 * request: a board that pinned a pool wants every pane describing THAT pool,
 * candles included, rather than the deepest one the search would have picked.
 */
export function notePool(
  pair: string,
  network: string,
  pool: {
    address: string
    dexName?: string
    volume24hUsd?: number | null
    leg: PoolLeg
  },
): void {
  if (!pair || !pool.address) return
  poolCache.set(`${network}:${pair}`, {
    pool: {
      id: `${network}_${pool.address}`,
      address: pool.address,
      network,
      dexName: pool.dexName ?? '',
      volume24h: pool.volume24hUsd ?? 0,
      leg: pool.leg,
    },
    ts: Date.now(),
  })
}

export function clearPoolCache(): void {
  poolCache.clear()
  lookups.clear()
}
