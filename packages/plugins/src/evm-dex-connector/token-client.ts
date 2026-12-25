// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  isEvmAddress,
  registerToken,
} from '@pairlens/market-engine/token-directory'
import { restFetch as fetch } from '@pairlens/market-engine/http'
import { fetchAnswer } from '../lib/fetch-answer'
import { EVM_CHAINS } from './chains'
import type { EvmChainConfig } from './chains'
import type { EvmToken } from './types'

// Token discovery is backed by GeckoTerminal (free, no API key, CORS-open) —
// the same source the wildcard chart data providers use, so the token a user
// picks here is the token whose pool gets charted.
const API_BASE = 'https://api.geckoterminal.com/api/v2'
const CACHE_TTL = 60 * 60 * 1000 // 1 hour

/** GeckoTerminal JSON:API token resource (subset we consume). */
type RawGtToken = {
  id?: string
  attributes?: {
    address?: string
    symbol?: string
    name?: string
    decimals?: number | null
  }
}

type RawGtPoolPage = {
  data?: Array<{
    relationships?: {
      base_token?: { data?: { id?: string } }
      quote_token?: { data?: { id?: string } }
    }
  }>
  included?: Array<RawGtToken>
}

// ── Per-network caches ──────────────────────────────────────────────

const topCache = new Map<string, { tokens: Array<EvmToken>; ts: number }>()

/**
 * Tokens explicitly resolved for trading (searched, or referenced in an
 * order). Kept separate from bulk discovery so balance scans stay small.
 */
const pinned = new Map<string, Map<string, EvmToken>>()

/** The coins a chain's pools are paid in, which no search decides about. */
function mainTokens(chain: EvmChainConfig): Array<EvmToken> {
  return [
    {
      address: chain.wrappedNativeAddress,
      symbol: `W${chain.nativeSymbol}`,
      name: `Wrapped ${chain.nativeSymbol}`,
      decimals: 18,
    },
    ...[chain.quote, ...chain.payTokens].map((token) => ({
      ...token,
      name: token.symbol,
    })),
  ]
}

/** ETH, BNB or POL itself. It is no token, so it has no contract to swap. */
function isOwnCoin(chain: EvmChainConfig, symbol: string): boolean {
  return symbol.toUpperCase() === chain.nativeSymbol
}

/** Where pools that hold the coin itself say it lives. Polygon's ends in 1010. */
const OWN_COIN = /^0x0{36}(0000|1010)$/

/**
 * A token that goes by the name of one of the main ones and is not it. Opening
 * one was enough to make "USDT" mean it for the rest of the session, and a coin
 * sold from a USDT pool after that would have been paid in it.
 */
function isImpostor(network: string, token: EvmToken): boolean {
  const chain = EVM_CHAINS[network]
  if (!chain) return false
  if (isOwnCoin(chain, token.symbol)) return !OWN_COIN.test(token.address)
  const real = mainTokens(chain).find(
    ({ symbol }) => symbol.toUpperCase() === token.symbol.toUpperCase(),
  )
  return (
    real !== undefined &&
    real.address.toLowerCase() !== token.address.toLowerCase()
  )
}

function pinToken(network: string, token: EvmToken): void {
  if (isImpostor(network, token)) return
  let byNetwork = pinned.get(network)
  if (!byNetwork) {
    byNetwork = new Map()
    pinned.set(network, byNetwork)
  }
  byNetwork.set(token.symbol.toUpperCase(), token)
  registerToken({
    network,
    symbol: token.symbol,
    address: token.address,
    decimals: token.decimals,
    name: token.name,
  })
}

export function getPinnedTokens(network: string): Array<EvmToken> {
  return [...(pinned.get(network)?.values() ?? [])]
}

function normalize(raw: RawGtToken): EvmToken | null {
  const a = raw.attributes
  if (!a?.address || !a.symbol || typeof a.decimals !== 'number') return null
  return {
    address: a.address,
    symbol: a.symbol,
    name: a.name ?? a.symbol,
    decimals: a.decimals,
  }
}

/**
 * Extract base tokens (in pool order) from a JSON:API pool page with
 * `include=base_token,quote_token`. Deduped by symbol — pools are
 * volume/relevance ranked, so the first hit per symbol is the best one.
 */
function extractBaseTokens(
  page: RawGtPoolPage,
  geckoNetwork: string,
): Array<EvmToken> {
  const byId = new Map<string, RawGtToken>()
  for (const inc of page.included ?? []) {
    if (inc.id) byId.set(inc.id, inc)
  }

  const seen = new Set<string>()
  const tokens: Array<EvmToken> = []
  for (const pool of page.data ?? []) {
    const baseId = pool.relationships?.base_token?.data?.id
    if (!baseId || !baseId.startsWith(`${geckoNetwork}_`)) continue
    const token = normalize(byId.get(baseId) ?? {})
    if (!token) continue
    const key = token.symbol.toUpperCase()
    if (seen.has(key)) continue
    seen.add(key)
    tokens.push(token)
  }
  return tokens
}

// ── Discovery ───────────────────────────────────────────────────────

/**
 * Top tokens on a network, extracted from its highest-volume pools and
 * registered in the shared token directory so charts resolve the same token.
 */
export async function getTopTokens(
  chain: EvmChainConfig,
  limit = 100,
): Promise<Array<EvmToken>> {
  const cached = topCache.get(chain.market)
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return cached.tokens.slice(0, limit)
  }

  try {
    const res = await fetch(
      `${API_BASE}/networks/${chain.geckoNetwork}/pools?sort=h24_volume_usd_desc&page=1&include=base_token,quote_token`,
    )
    if (!res.ok) return cached?.tokens.slice(0, limit) ?? []

    const tokens = extractBaseTokens(
      (await res.json()) as RawGtPoolPage,
      chain.geckoNetwork,
    )
    for (const token of tokens) {
      if (isImpostor(chain.market, token)) continue
      registerToken({
        network: chain.market,
        symbol: token.symbol,
        address: token.address,
        decimals: token.decimals,
        name: token.name,
      })
    }

    if (tokens.length > 0) {
      topCache.set(chain.market, { tokens, ts: Date.now() })
    }
    return tokens.slice(0, limit)
  } catch {
    return cached?.tokens.slice(0, limit) ?? []
  }
}

// ── Search ──────────────────────────────────────────────────────────

/**
 * Search tokens by symbol/name/address on one network. Results are pinned —
 * a token surfaced via search is one the user may trade next, and the pin
 * guarantees the order resolves to the exact token they saw.
 */
export async function searchTokens(
  chain: EvmChainConfig,
  query: string,
  limit = 50,
): Promise<Array<EvmToken>> {
  if (!query) return []
  const res = await fetchAnswer(
    'GeckoTerminal',
    `${API_BASE}/search/pools?query=${encodeURIComponent(query)}&network=${chain.geckoNetwork}&page=1&include=base_token,quote_token`,
  )
  if (!res) return []

  const tokens = extractBaseTokens(
    (await res.json()) as RawGtPoolPage,
    chain.geckoNetwork,
  ).slice(0, limit)
  for (const token of tokens) {
    pinToken(chain.market, token)
  }
  return tokens
}

// ── Resolution (for order execution) ────────────────────────────────

/** Fetch a single token's metadata by contract address. */
async function fetchTokenByAddress(
  chain: EvmChainConfig,
  address: string,
): Promise<EvmToken | null> {
  const res = await fetchAnswer(
    'GeckoTerminal',
    `${API_BASE}/networks/${chain.geckoNetwork}/tokens/${address}`,
  )
  const json = (await res?.json()) as { data?: RawGtToken } | undefined
  return normalize(json?.data ?? {})
}

/**
 * Resolve a pair leg (symbol or contract address) to a token. Priority:
 * the chain's main tokens → pinned tokens → top-tokens cache →
 * address lookup → network-filtered search.
 *
 * Exactly that token or none, and a throw when nobody answered. The search answers with whatever is closest, and
 * the closest thing to a coin the chain does not have is a different coin:
 * "BNB" on BNB Chain, where it is WBNB, was answered with BNBTiger.
 */
export async function resolveToken(
  chain: EvmChainConfig,
  symbolOrAddress: string,
): Promise<EvmToken | null> {
  const key = symbolOrAddress.toUpperCase()

  // Written down, so without a network call, by symbol or by address.
  const main = mainTokens(chain).find(
    ({ symbol, address }) =>
      symbol.toUpperCase() === key || address.toUpperCase() === key,
  )
  if (main) {
    // Whose balance is read follows from the pins.
    pinToken(chain.market, main)
    return main
  }

  // Swaps are made in the wrapped coin. Whatever else is called ETH is a fake.
  if (isOwnCoin(chain, key)) return null

  const pinnedHit = pinned.get(chain.market)?.get(key)
  if (pinnedHit) return pinnedHit

  const cachedTop = topCache
    .get(chain.market)
    ?.tokens.find((t) => t.symbol.toUpperCase() === key)
  if (cachedTop) return cachedTop

  if (isEvmAddress(symbolOrAddress)) {
    const token = await fetchTokenByAddress(chain, symbolOrAddress)
    if (token) pinToken(chain.market, token)
    return token
  }

  const results = await searchTokens(chain, symbolOrAddress, 10)
  return results.find((t) => t.symbol.toUpperCase() === key) ?? null
}

export function clearTokenCaches(): void {
  topCache.clear()
  pinned.clear()
}
