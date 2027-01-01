// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  isTokenAddress,
  lookupToken,
} from '@pairlens/market-engine/token-directory'
import {
  isProviderThrottledError,
  isTransportError,
} from '@pairlens/market-engine/errors'
import {
  bestPool,
  coinOfPair,
  legOf,
  sameSymbol,
} from '@pairlens/market-engine/pool-leg'
import { restFetch as fetch } from '@pairlens/market-engine/http'
import { assertNotThrottled } from '@pairlens/market-engine/provider-throttle'

import { DEXPAPRIKA_PROVIDER } from './throttle'
import type { PoolLeg, PoolToken } from '@pairlens/market-engine/pool-leg'

const API_BASE = 'https://api.dexpaprika.com'

type PoolInfo = {
  id: string
  network: string
  dexName: string
  volume24h: number
  /** Which of the pool's two coins the pair's price is. */
  leg: PoolLeg
}

/** Map a Pairlens market id to a DexPaprika network slug. */
const MARKET_NETWORKS: Record<string, string> = {
  jupiter: 'solana',
  solana: 'solana',
  ethereum: 'ethereum',
  base: 'base',
  arbitrum: 'arbitrum',
  bsc: 'bsc',
  polygon: 'polygon',
  optimism: 'optimism',
  avalanche: 'avalanche',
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
      `DexPaprika has no prices for '${market}', it is not a chain`,
    )
  }
  return networkForMarket(market)
}

const poolCache = new Map<string, { pool: PoolInfo; ts: number }>()
const CACHE_TTL = 60 * 60 * 1000 // 1 hour

type RawPool = {
  id: string
  chain?: string
  dex_name?: string
  volume_usd_24h?: number
  liquidity_usd?: number
  tokens?: Array<{ id?: string; symbol?: string }>
}

/** What a pool's own page adds to its row in a list: which coin is first. */
export type RawPoolLegs = {
  base_token_id?: string
  quote_token_id?: string
  tokens?: Array<{ id?: string; symbol?: string }>
}

/** The pool's two coins, first one first. */
export function poolLegs(raw: RawPoolLegs): {
  base: PoolToken
  quote: PoolToken
} {
  const tokens = raw.tokens ?? []
  const leg = (id: string | undefined, fallback: number): PoolToken => {
    const token = tokens.find((t) => id && t.id === id) ?? tokens.at(fallback)
    return { address: token?.id ?? null, symbol: token?.symbol ?? null }
  }
  return { base: leg(raw.base_token_id, 0), quote: leg(raw.quote_token_id, 1) }
}

/** The coin a pair is about: the token it was pinned to, or else its symbol. */
export function pairCoin(pair: string, network: string): PoolToken {
  const [base = ''] = pair.split('-')
  return coinOfPair(pair, lookupToken(network, base)?.address)
}

/**
 * A page of the network's pools, optionally only those holding one token.
 *
 * `/pools/search` is the one listing DexPaprika still serves: the per-network
 * and per-token lists it replaced answer 410. Two things about it are not
 * obvious. Tokens come back without a symbol unless `detailed` asks for it, and
 * the symbol is what a pair is matched on. And a parameter it does not know is
 * a 400 rather than ignored, so the spelling here is load-bearing.
 *
 * An empty answer and an error read as no pools. A refusal does not, and
 * neither does a request that never got through: see `neverAsked`.
 */
async function searchPools(
  network: string,
  filters: Record<string, string>,
): Promise<Array<RawPool>> {
  const query = new URLSearchParams({
    order_by: 'volume_usd_24h',
    sort: 'desc',
    detailed: 'true',
    ...filters,
  })
  const res = await fetch(
    `${API_BASE}/networks/${network}/pools/search?${query}`,
  )
  assertNotThrottled(res, DEXPAPRIKA_PROVIDER)
  if (!res.ok) return []
  const data = (await res.json()) as { results?: Array<RawPool> }
  return data.results ?? []
}

/**
 * Whether a failure says nothing at all about the pair.
 *
 * In a browser every request to this provider fails that way, because it sends
 * no CORS header. Reading that as "no pool" made it an ANSWER: the manager
 * stopped walking, DexScreener behind it was never asked, and Pool stats said
 * "SOL-USDC isn't available on Jupiter" each time GeckoTerminal was busy.
 */
function neverAsked(err: unknown): boolean {
  return isProviderThrottledError(err) || isTransportError(err)
}

/**
 * Which coin of the pool is the pair's.
 *
 * A list names a pool's coins in no particular order, and every price this
 * provider serves is about the first one, so its own page is asked. One request
 * per pair and hour: the answer is cached with the pool.
 */
async function toPoolInfo(
  raw: RawPool,
  coin: PoolToken,
  network: string,
): Promise<PoolInfo> {
  const res = await fetch(`${API_BASE}/networks/${network}/pools/${raw.id}`)
  assertNotThrottled(res, DEXPAPRIKA_PROVIDER)
  if (!res.ok) throw new Error(`DexPaprika pool ${raw.id}: HTTP ${res.status}`)
  const leg = legOf(coin, poolLegs((await res.json()) as RawPoolLegs))
  if (!leg) throw new Error(`DexPaprika pool ${raw.id} does not hold the coin`)
  return {
    id: raw.id,
    network: raw.chain ?? network,
    dexName: raw.dex_name ?? '',
    volume24h: raw.volume_usd_24h ?? 0,
    leg,
  }
}

/**
 * Resolve the base token's address for a pair. Priority:
 * 1. The base IS an address (memecoin pairs can carry the address directly)
 * 2. The shared token directory (populated by DEX connectors on search/
 *    discovery, so charts follow the exact token the user selected)
 * 3. DexPaprika token search, filtered to this network + exact symbol
 */
async function resolveBaseAddress(
  base: string,
  network: string,
): Promise<string | null> {
  if (isTokenAddress(base)) return base

  const pinned = lookupToken(network, base)
  if (pinned) return pinned.address

  try {
    const res = await fetch(
      `${API_BASE}/search?query=${encodeURIComponent(base)}`,
    )
    if (!res.ok) return null
    const data = (await res.json()) as {
      tokens?: Array<{ id?: string; symbol?: string; chain?: string }>
    }
    const match = (data.tokens ?? []).find(
      (t) =>
        t.chain === network &&
        (t.symbol ?? '').toUpperCase() === base.toUpperCase() &&
        t.id,
    )
    return match?.id ?? null
  } catch (err) {
    if (neverAsked(err)) throw err
    return null
  }
}

/** The pool with the most real trade, the quoted ones first. See `bestPool`. */
function mostTraded(
  pools: Array<RawPool>,
  quoted: (pool: RawPool) => boolean,
): RawPool | null {
  return bestPool(pools, (p) => ({
    volumeUsd: p.volume_usd_24h ?? null,
    reserveUsd: p.liquidity_usd ?? null,
    quoted: quoted(p),
  }))
}

/**
 * Pick the best pool for a base token: the one with the most real trade in the
 * requested quote currency, else the one with the most of all.
 */
async function resolvePoolByTokenAddress(
  address: string,
  quote: string,
  network: string,
): Promise<RawPool | null> {
  try {
    const pools = await searchPools(network, {
      token_address: address,
      // On 2027-01-01 the top ten SOL pools by volume each held less than
      // a cent. Start with a full page by liquidity, then let bestPool weigh
      // both. A fixed minimum would hide small tokens' only pools.
      order_by: 'liquidity_usd',
      limit: '100',
    })
    return mostTraded(pools, (p) =>
      (p.tokens ?? []).some(
        (t) => t.id !== address && sameSymbol(t.symbol, quote),
      ),
    )
  } catch (err) {
    if (neverAsked(err)) throw err
    return null
  }
}

/**
 * Resolve a trading pair (e.g. "SOL-USDC", or "<address>-USDC" for memecoins)
 * to the most liquid DexPaprika pool on the given network. Caches for 1 hour.
 *
 * null means the provider answered and there is no pool. A request that never
 * got through throws, so whoever asked can try the next provider.
 */
export async function resolvePool(
  pair: string,
  network = 'solana',
): Promise<PoolInfo | null> {
  const cacheKey = `${network}:${pair}`
  const cached = poolCache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.pool

  const [base, quote] = pair.split('-')
  if (!base || !quote) return null
  const found = await findPool(base, quote, network)
  if (!found) return null
  const pool = await toPoolInfo(found.raw, found.coin, network)
  poolCache.set(cacheKey, { pool, ts: Date.now() })
  return pool
}

async function findPool(
  base: string,
  quote: string,
  network: string,
): Promise<{ raw: RawPool; coin: PoolToken } | null> {
  const wantBase = base.toUpperCase()
  const wantQuote = quote.toUpperCase()

  try {
    // Fast path for majors: scan the network's highest-volume pools and match
    // token symbols. Skipped when the base is an address or a connector pinned
    // the token — those must resolve by address.
    if (!isTokenAddress(base) && !lookupToken(network, base)) {
      const pools = await searchPools(network, {
        limit: '100',
        // The top of the volume ranking is wash-traded pools with nothing in
        // them: on 2026-12-23 Solana's first was $624M across 24 trades and no
        // liquidity. They push real pairs off the page.
        liquidity_usd_min: '10000',
      })
      const matches = pools.filter((p) => {
        const symbols = (p.tokens ?? []).map((t) =>
          (t.symbol ?? '').toUpperCase(),
        )
        return symbols.includes(wantBase) && symbols.includes(wantQuote)
      })
      const raw = mostTraded(matches, () => true)
      if (raw) return { raw, coin: { symbol: base } }
    }

    // Long-tail path (memecoins): resolve the base token's address, then pick
    // the deepest pool for that exact token.
    const address = await resolveBaseAddress(base, network)
    if (!address) return null

    const raw = await resolvePoolByTokenAddress(address, wantQuote, network)
    return raw && { raw, coin: { address } }
  } catch (err) {
    if (neverAsked(err)) throw err
    return null
  }
}

export function clearPoolCache(): void {
  poolCache.clear()
}
