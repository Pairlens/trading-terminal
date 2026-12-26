// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A chain's ranked pools, read as rows of a pair list.
 *
 * On-chain tokens are in no catalog: they are created by the minute and named
 * by whoever made them. What stands in for one is the chain's own listing by
 * volume, held to the pool map's quality bar.
 */
import type { PoolListingEntry } from '@pairlens/shared/instrument-types'

import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import { dexChain } from '@/lib/dex/chain-catalog'
import { isRankablePool, titleCaseVenue } from '@/lib/dex/pool-math'

/**
 * One row per pair and chain, most traded first.
 *
 * The same two tokens trade in several pools at once, one per exchange and fee
 * tier. They are one pair to someone choosing what to look at, so the busiest
 * pool speaks for it.
 */
export function onchainPairs(
  rows: ReadonlyArray<{ market: string; pool: PoolListingEntry }>,
): Array<PairEntry> {
  const byPair = new Map<string, PairEntry>()

  for (const { market, pool } of rows) {
    // No address, no row: a ticker alone names hundreds of tokens.
    if (!pool.baseAddress || !pool.baseSymbol || pool.priceUsd === null) {
      continue
    }
    if (!isRankablePool(pool)) continue

    const quote = pool.quoteSymbol ?? 'USDC'
    const id = `${market}:${pool.baseAddress}-${quote}`
    const volumeUsd = pool.volume24hUsd ?? 0
    const held = byPair.get(id)
    if (held?.live && (held.live.volumeUsd ?? 0) >= volumeUsd) continue

    byPair.set(id, {
      id,
      symbol: `${pool.baseSymbol}-${quote}`,
      name: pool.baseSymbol,
      base: pool.baseSymbol,
      quote,
      assetClass: 'dex',
      categories: [],
      rank: 0,
      chain: market,
      address: pool.baseAddress,
      live: {
        price: pool.priceUsd,
        change24h: pool.change24hPct,
        volumeUsd: pool.volume24hUsd,
        liquidityUsd: pool.reserveUsd,
        buys: pool.trades24h?.buys ?? null,
        sells: pool.trades24h?.sells ?? null,
        venue: [dexChain(market)?.displayName, titleCaseVenue(pool.dexName)]
          .filter(Boolean)
          .join(' · '),
      },
    })
  }

  return [...byPair.values()]
    .sort((a, b) => (b.live?.volumeUsd ?? 0) - (a.live?.volumeUsd ?? 0))
    .map((entry, position) => ({ ...entry, rank: position + 1 }))
}
