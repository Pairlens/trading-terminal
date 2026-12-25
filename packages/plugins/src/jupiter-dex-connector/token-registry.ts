// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  isSolanaAddress,
  registerToken,
} from '@pairlens/market-engine/token-directory'
import { restFetch as fetch } from '@pairlens/market-engine/http'
import type { JupiterToken } from './types'

// Jupiter Token API v2 (free "lite" tier — no API key required).
// The legacy token.jup.ag/strict list was deprecated and its host no longer
// resolves; v2 exposes dedicated search + top-traded endpoints instead of one
// monolithic list. https://dev.jup.ag/docs/token-api
const BASE_URL = 'https://lite-api.jup.ag/tokens/v2'
const TOP_TRADED_URL = `${BASE_URL}/toptraded/24h`
const searchUrl = (query: string) =>
  `${BASE_URL}/search?query=${encodeURIComponent(query)}`

const CACHE_TTL = 60 * 60 * 1000 // 1 hour

/** Raw v2 token shape (subset we consume). `id` is the mint address. */
type RawV2Token = {
  id: string
  symbol: string
  name: string
  decimals: number
  icon?: string
  tags?: Array<string>
}

function normalize(raw: RawV2Token): JupiterToken {
  return {
    address: raw.id,
    symbol: raw.symbol,
    name: raw.name,
    decimals: raw.decimals,
    logoURI: raw.icon,
    tags: raw.tags,
  }
}

async function fetchTokens(url: string): Promise<Array<JupiterToken>> {
  try {
    const res = await fetch(url)
    if (!res.ok) return []
    const raw = (await res.json()) as Array<RawV2Token>
    return Array.isArray(raw) ? raw.map(normalize) : []
  } catch {
    return []
  }
}

// ── Top-traded cache (discovery) ────────────────────────────────────

let topTokens: Array<JupiterToken> = []
let topFetchTs = 0
let topLoading: Promise<void> | null = null

async function ensureTopLoaded(): Promise<void> {
  if (topTokens.length > 0 && Date.now() - topFetchTs < CACHE_TTL) return
  if (topLoading) return topLoading

  topLoading = (async () => {
    const tokens = await fetchTokens(TOP_TRADED_URL)
    if (tokens.length > 0) {
      topTokens = tokens
      topFetchTs = Date.now()
    }
    // On failure keep the existing cache (possibly empty — discovery degrades
    // to an empty page rather than throwing).
  })().finally(() => {
    topLoading = null
  })

  return topLoading
}

// ── Symbol resolution cache (swaps) ─────────────────────────────────

const symbolIndex = new Map<string, JupiterToken>()

/**
 * The coins everything else is paid in, by the one mint each of them has.
 *
 * Anybody can deploy a token called USDC, and seven had on the day this was
 * written. Looked up like any other name, opening one of those was enough to
 * make the next "SOL to USDC" buy it.
 */
const MAIN_TOKENS = new Map<string, JupiterToken>(
  [
    {
      address: 'So11111111111111111111111111111111111111112',
      symbol: 'SOL',
      name: 'Wrapped SOL',
      decimals: 9,
    },
    {
      address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
    },
    {
      address: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
      symbol: 'USDT',
      name: 'USDT',
      decimals: 6,
    },
  ].map((token) => [token.symbol, token]),
)

/** A token that goes by the name of one of the main ones and is not it. */
function isImpostor(token: JupiterToken): boolean {
  const main = MAIN_TOKENS.get(token.symbol.toUpperCase())
  return main !== undefined && main.address !== token.address
}

/**
 * Pin a symbol → mint binding for this session. Also published to the shared
 * token directory so the chart data providers resolve pools for the SAME
 * mint the user is trading — memecoin symbols collide constantly.
 */
function pinToken(token: JupiterToken): void {
  if (isImpostor(token)) return
  symbolIndex.set(token.symbol.toUpperCase(), token)
  registerToken({
    network: 'solana',
    symbol: token.symbol,
    address: token.address,
    decimals: token.decimals,
    name: token.name,
  })
}

/** Lookups on their way, by exactly what was asked: a mint is case-sensitive. */
const resolving = new Map<string, Promise<JupiterToken | null>>()

/**
 * Resolve a symbol (e.g. "SOL") or a raw mint address to a Jupiter token via
 * the search endpoint.
 *
 * Exactly that token or none. The search answers with whatever is closest, and
 * the closest thing to a coin Solana does not have is a different coin.
 *
 * Everyone who asks while the answer is on its way shares it. An on-chain board
 * opens with a chart, a ticket and three route quotes that all need the same
 * two tokens, and six searches in one burst is what this host refuses.
 */
export function resolveToken(symbol: string): Promise<JupiterToken | null> {
  const key = symbol.toUpperCase()
  const main = MAIN_TOKENS.get(key)
  if (main) {
    pinToken(main)
    return Promise.resolve(main)
  }
  const cached = symbolIndex.get(key)
  if (cached) return Promise.resolve(cached)
  const pending = resolving.get(symbol)
  if (pending) return pending

  const lookup = searchToken(symbol).finally(() => {
    resolving.delete(symbol)
  })
  resolving.set(symbol, lookup)
  return lookup
}

async function searchToken(symbol: string): Promise<JupiterToken | null> {
  const key = symbol.toUpperCase()
  const results = await fetchTokens(searchUrl(symbol))
  const match =
    results.find((t) =>
      isSolanaAddress(symbol)
        ? t.address === symbol
        : t.symbol.toUpperCase() === key,
    ) ?? null
  if (match) {
    symbolIndex.set(key, match)
    pinToken(match)
  }
  return match
}

/**
 * Mint → token, or a cached null. Separate from `symbolIndex` on purpose: this
 * one is never consulted by symbol and never pins anything.
 */
const mintIndex = new Map<string, JupiterToken | null>()

/**
 * Resolve a MINT to its metadata WITHOUT pinning anything.
 *
 * `resolveToken` is the trading path: it pins (symbol → mint) for the session
 * and publishes to the shared token directory, which is last-write-wins. That
 * is right when the user picked the token. It is dangerous when the mint came
 * from somewhere the user did not choose: an LP position's pool can hold a
 * token calling itself USDC, and labelling that row through the trading path
 * would re-point USDC for every later swap, chart and pool lookup in the
 * session.
 *
 * So this reads only, and only accepts an EXACT address match. A search that
 * does not return the mint asked about answers null rather than the closest
 * thing, and the null is cached so a scam mint is not re-queried per refresh.
 */
export async function lookupTokenByMint(
  mint: string,
): Promise<JupiterToken | null> {
  if (!isSolanaAddress(mint)) return null
  const known = getKnownTokenByMint(mint)
  if (known) return known
  const cached = mintIndex.get(mint)
  if (cached !== undefined) return cached
  const results = await fetchTokens(searchUrl(mint))
  const match = results.find((t) => t.address === mint) ?? null
  mintIndex.set(mint, match)
  return match
}

/** Look up an already-seen token by its mint (for balance labelling). */
export function getKnownTokenByMint(mint: string): JupiterToken | null {
  for (const t of symbolIndex.values()) {
    if (t.address === mint) return t
  }
  for (const t of topTokens) {
    if (t.address === mint) return t
  }
  return null
}

/** Resolve a pair (e.g. "SOL-USDC") to input/output mints. */
export async function resolvePairMints(
  pair: string,
): Promise<{ inputMint: string; outputMint: string } | null> {
  const [base, quote] = pair.split('-')
  if (!base || !quote) return null

  const baseToken = await resolveToken(base)
  const quoteToken = await resolveToken(quote)
  if (!baseToken || !quoteToken) return null

  return { inputMint: baseToken.address, outputMint: quoteToken.address }
}

/** Search tokens by symbol or name (server-side via the v2 search endpoint). */
export async function searchTokens(
  query: string,
  limit = 50,
): Promise<Array<JupiterToken>> {
  if (!query) return []
  const results = await fetchTokens(searchUrl(query))
  const sliced = results.slice(0, limit)
  // Pin first-seen-per-symbol (results are relevance/liquidity ranked) so a
  // trade placed on a searched pair resolves to the token the user saw.
  const seen = new Set<string>()
  for (const t of sliced) {
    const key = t.symbol.toUpperCase()
    if (seen.has(key) || symbolIndex.has(key)) continue
    seen.add(key)
    pinToken(t)
  }
  return sliced
}

/** Get top-traded tokens for discovery. */
export async function getTopTokens(limit = 100): Promise<Array<JupiterToken>> {
  await ensureTopLoaded()
  const tokens = topTokens.slice(0, limit)
  // Publish to the shared directory (first-seen-per-symbol wins) so charts
  // resolve the same mints discovery showed. Symbols already pinned via
  // search/trade are skipped — the user's selection stays authoritative.
  const seen = new Set<string>()
  for (const t of tokens) {
    const key = t.symbol.toUpperCase()
    if (seen.has(key) || symbolIndex.has(key) || isImpostor(t)) continue
    seen.add(key)
    registerToken({
      network: 'solana',
      symbol: t.symbol,
      address: t.address,
      decimals: t.decimals,
      name: t.name,
    })
  }
  return tokens
}

export function clearTokenCache(): void {
  topTokens = []
  topFetchTs = 0
  symbolIndex.clear()
  mintIndex.clear()
  resolving.clear()
}
