// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the panels of the on-chain board read, apart from how they draw it.
 *
 * Separate from the panels because two things read it: the panels, and
 * `discovery-warmers.tsx`, which asks for the same answers before the board is
 * opened. One hook for both is what keeps the second from asking for something
 * slightly different and paying for it twice.
 */
import { useEffect, useMemo } from 'react'

import type { PoolListingEntry } from '@pairlens/shared/instrument-types'

import type { SelectedPool } from '@/lib/dex/discovery-store'
import { useChainGas, useDexChains } from '@/hooks/use-dex-chains'
import { usePriceImpactTiers } from '@/hooks/use-price-impact-tiers'
import {
  DISCOVERY_POOL_LISTING,
  useChainStats,
  usePoolListing,
  usePoolStats,
} from '@/hooks/use-pool-stats'
import { useDexDiscoveryStore } from '@/lib/dex/discovery-store'
import { isRankablePool } from '@/lib/dex/pool-math'
import { poolPairKey } from '@/lib/dex/pool-pair'

/** The one size the pool panel quotes. The three-size grid lives on the pool desk. */
const IMPACT_SIZES = [10_000] as const

/** A day in quarter hours: the pool panel's chart is wide enough to show them. */
export const POOL_CHART_WINDOW = { timeframe: '15m', limit: 96 }

/** The chain rail: every chain, its day, and what gas costs on it. */
export function useChainRail() {
  const rows = useDexChains()
  const chain = useDexDiscoveryStore((s) => s.chain)
  const setChain = useDexDiscoveryStore((s) => s.setChain)

  const connected = useMemo(() => rows.filter((r) => r.connected), [rows])
  const markets = useMemo(() => connected.map((r) => r.market), [connected])
  const displayNames = useMemo(
    () =>
      Object.fromEntries(
        connected.map((r) => [r.market, r.displayName]),
      ) as Record<string, string>,
    [connected],
  )

  // The board opens on a chain rather than on nothing: the first connected
  // one, which is also what the pool map needs before it can rank anything.
  const firstConnected = connected[0]?.market ?? null

  // The selected chain leads the sweep. Its aggregate is summed from the same
  // listing page the pool map is already fetching for it, so the two collapse
  // into one request and the row the reader is looking at fills first rather
  // than last.
  //
  // `?? firstConnected` is doing real work: the selection is not persisted, so
  // on a cold board `chain` is null for the first render and the effect below
  // fills it on the second. React Query keeps the queryFn a fetch started
  // with, so a lead named one render late is a lead that never applies, and
  // the row the reader lands on would queue with the rest of the sweep. The
  // board opens on the first connected chain; naming it here is the same
  // answer the effect is about to reach.
  const stats = useChainStats(markets, displayNames, {
    leadMarket: chain ?? firstConnected,
  })
  const { gweiByMarket } = useChainGas(rows)

  useEffect(() => {
    if (chain === null && firstConnected) setChain(firstConnected)
  }, [chain, firstConnected, setChain])

  return { rows, chain, setChain, stats, gweiByMarket }
}

/**
 * A listing row carried over to the panes that follow the selection.
 *
 * Identity AND the row's own figures. The detail pane paints those figures
 * straight away instead of holding a column of dashes over a provider round
 * trip — they are the same numbers the tile the user just clicked is drawn
 * from, so the board cannot contradict itself while it waits.
 */
export function toSelection(
  pool: PoolListingEntry,
  market: string,
): SelectedPool {
  return {
    market,
    address: pool.address,
    name: pool.name,
    dexName: pool.dexName,
    baseAddress: pool.baseAddress,
    baseSymbol: pool.baseSymbol,
    quoteSymbol: pool.quoteSymbol,
    listed: {
      priceUsd: pool.priceUsd,
      change24hPct: pool.change24hPct,
      volume24hUsd: pool.volume24hUsd,
      reserveUsd: pool.reserveUsd,
      trades24h: pool.trades24h ?? null,
      fdvUsd: pool.fdvUsd ?? null,
    },
  }
}

/** The pool a chain is about: the most traded one past the quality floor. */
export function topPoolByVolume(
  pools: ReadonlyArray<PoolListingEntry>,
): PoolListingEntry | null {
  let top: PoolListingEntry | null = null
  for (const pool of pools) {
    if (!isRankablePool(pool)) continue
    if (!top || (pool.volume24hUsd ?? 0) > (top.volume24hUsd ?? 0)) top = pool
  }
  return top
}

/** The pools of the chain in view, with one of them picked. */
export function useChainPools() {
  const chain = useDexDiscoveryStore((s) => s.chain)
  const selected = useDexDiscoveryStore((s) => s.selectedPool)
  const userPicked = useDexDiscoveryStore((s) => s.userPicked)
  const autoSelectPool = useDexDiscoveryStore((s) => s.autoSelectPool)

  // The volume ranking, three pages deep: on bot-heavy chains the provider's
  // trending page holds almost none of the real top pools, and the quality bar
  // needs a wide enough net to keep a full mosaic after it strips the fakes.
  const listing = usePoolListing(chain, true, DISCOVERY_POOL_LISTING)
  const { pools } = listing

  /**
   * The board's own default.
   *
   * Without it this map opened beside a detail pane reading "No pool selected"
   * and a flow pane reading "Pick a pool", which is a discovery board asking to
   * be told what to discover. Seeded from the deepest-volume pool regardless of
   * the active mode, because that is the pool a chain is about. A click sets
   * `userPicked` and the store stops listening.
   */
  const listed = useMemo(
    () => new Set(pools.map((pool) => pool.address)),
    [pools],
  )
  const needsSeed =
    selected === null || (!userPicked && !listed.has(selected.address))
  const topByVolume = useMemo(() => topPoolByVolume(pools), [pools])

  useEffect(() => {
    if (!chain || !needsSeed || !topByVolume) return
    autoSelectPool(toSelection(topByVolume, chain))
  }, [chain, needsSeed, topByVolume, autoSelectPool])

  return { chain, selected, listing }
}

/** The state of the picked pool, and what a trade of $10k does to it. */
export function useSelectedPoolState() {
  const pool = useDexDiscoveryStore((s) => s.selectedPool)
  const pairKey = pool ? poolPairKey(pool) : undefined

  // Pinned to the selected pool's own address, not re-resolved from the pair:
  // the map row already identified it, and the resolver would spend a request
  // to maybe pick a different pool for the same two tokens.
  const state = usePoolStats(pool?.market, pairKey, true, pool?.address)
  const [impact] = usePriceImpactTiers(
    pool?.market,
    pairKey,
    state.stats,
    Boolean(pool),
    IMPACT_SIZES,
  )

  return { pool, pairKey, state, impact }
}
