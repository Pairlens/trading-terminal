// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which coin of a pool a price belongs to.
 *
 * A pool holds two coins and a data source names one of them first. That order
 * is the pool's own (on EVM chains it follows from the two addresses) and says
 * nothing about the pair somebody opened: ETH on Arbitrum trades mostly in
 * `WBTC / WETH` and `USDC / WETH`. Every price a source publishes about "the
 * pool" is the price of the first coin, so reading it as the price of the pair
 * showed ETH at 49,402 (Bitcoin) and at 0.9995 (the dollar).
 *
 * So whoever reads a pool for a pair asks here which leg the pair's coin is,
 * and turns the answer around when it is the second one.
 */
import { isTokenAddress } from '@pairlens/shared/market-ref'

import type { Candle } from '@pairlens/shared/types'
import type { PoolStats } from '@pairlens/shared/instrument-types'

export type PoolLeg = 'base' | 'quote'

/** One coin, by whatever is known of it. An address decides over a symbol. */
export type PoolToken = {
  address?: string | null
  symbol?: string | null
}

/** The wrapped form a pool holds of a coin that is not a token itself. */
const WRAPPED: Record<string, string> = {
  ETH: 'WETH',
  BNB: 'WBNB',
  POL: 'WPOL',
  MATIC: 'WPOL',
  AVAX: 'WAVAX',
  SOL: 'WSOL',
  BTC: 'WBTC',
}

function symbolOf(value: string): string {
  const symbol = value.trim().toUpperCase().replace(/^\$/, '')
  return WRAPPED[symbol] ?? symbol
}

export function sameSymbol(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  if (!a?.trim() || !b?.trim()) return false
  return symbolOf(a) === symbolOf(b)
}

function sameToken(wanted: PoolToken, leg: PoolToken): boolean {
  if (wanted.address && leg.address) {
    return wanted.address.toLowerCase() === leg.address.toLowerCase()
  }
  return sameSymbol(wanted.symbol, leg.symbol)
}

/** The leg `coin` is in this pool, or null when the pool does not hold it. */
export function legOf(
  coin: PoolToken,
  pool: { base: PoolToken; quote: PoolToken },
): PoolLeg | null {
  if (sameToken(coin, pool.base)) return 'base'
  if (sameToken(coin, pool.quote)) return 'quote'
  return null
}

/** The coin a pair key opens: `0xc02a…-USDC` by address, `ETH-USDC` by name. */
export function coinOfPair(pair: string, address?: string | null): PoolToken {
  const base = pair.split('-')[0] ?? ''
  return isTokenAddress(base)
    ? { address: base }
    : { address: address ?? null, symbol: base }
}

type Candidate = {
  volumeUsd: number | null
  /** What the pool holds, or null where the source does not say. */
  reserveUsd: number | null
  /** Its other coin is the currency the pair asked for. */
  quoted: boolean
}

/**
 * How small the pool in the currency asked for may be, next to the best one,
 * before the best one is read instead. All of them price the coin in dollars,
 * so the currency is a preference and a pool nobody uses does not earn it.
 */
const MIN_SHARE_OF_BEST = 0.01

/**
 * The pool to read a pair's price from, out of those that hold its coin: the
 * one where the smaller of what trades in it in a day and what lies in it is
 * largest.
 *
 * Neither is enough alone. Volume is painted: on 2026-12-25 Solana's busiest
 * SOL / USDC was a day old, had traded $87M and held $10, and its chart was the
 * 29 hours it had existed. Liquidity is painted too, by pairing a coin with one
 * whose price is made up. A pool somebody trades in for real has both.
 *
 * A pool the source has no word on holds nothing as far as anybody can tell
 * (that SOL / USDC came without one). Only a list that says it of no pool at all
 * is ranked by volume alone.
 */
export function bestPool<T>(
  pools: Array<T>,
  read: (pool: T) => Candidate,
): T | null {
  const candidates = pools.map((pool) => ({ pool, ...read(pool) }))
  const told = candidates.some((c) => c.reserveUsd !== null)
  const ranked = candidates
    .map(({ pool, volumeUsd, reserveUsd, quoted }) => {
      const volume = volumeUsd ?? 0
      const depth = told ? Math.min(volume, reserveUsd ?? 0) : volume
      return { pool, quoted, volume, depth }
    })
    .sort((a, b) => b.depth - a.depth || b.volume - a.volume)
  const best = ranked.at(0)
  if (!best) return null
  const quoted = ranked.find((candidate) => candidate.quoted)
  return quoted && quoted.depth >= best.depth * MIN_SHARE_OF_BEST
    ? quoted.pool
    : best.pool
}

function inverse(value: number | null): number | null {
  return value !== null && value > 0 ? 1 / value : null
}

/**
 * The same pool, told from its other coin.
 *
 * What a source measured of the first coin alone (its change, its value fully
 * diluted) says nothing about the second and goes, rather than staying under
 * the wrong name. The pool's own name stays: it is what the venue calls it.
 */
export function turnPoolStats(stats: PoolStats): PoolStats {
  return {
    ...stats,
    baseSymbol: stats.quoteSymbol,
    quoteSymbol: stats.baseSymbol,
    priceUsd: stats.quotePriceUsd,
    quotePriceUsd: stats.priceUsd,
    priceInQuote: inverse(stats.priceInQuote),
    change1hPct: null,
    change24hPct: null,
    baseReserve: stats.quoteReserve,
    quoteReserve: stats.baseReserve,
    trades24h: stats.trades24h && {
      ...stats.trades24h,
      buys: stats.trades24h.sells,
      sells: stats.trades24h.buys,
      buyers: stats.trades24h.sellers,
      sellers: stats.trades24h.buyers,
    },
    buyVolume24hUsd: stats.sellVolume24hUsd,
    sellVolume24hUsd: stats.buyVolume24hUsd,
    fdvUsd: null,
  }
}

const DAY_MS = 24 * 60 * 60_000

/**
 * The day's change of a coin whose source publishes none, off its own hourly
 * bars. Null when they do not reach back a day.
 */
export function dayChangePct(
  hourly: Array<Candle>,
  last: number,
  now = Date.now(),
): number | null {
  const start = hourly
    .filter((bar) => bar.ts <= now - DAY_MS + 60 * 60_000)
    .at(-1)
  if (!start || !(start.open > 0) || !(last > 0)) return null
  return (last / start.open - 1) * 100
}
