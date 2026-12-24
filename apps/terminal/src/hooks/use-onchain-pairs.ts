// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'

import type { DexChainRow } from '@/hooks/use-dex-chains'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import { useDexChains } from '@/hooks/use-dex-chains'
import { usePoolListings } from '@/hooks/use-pool-stats'
import { onchainPairs } from '@/lib/dex/onchain-pairs'

/** Every connected chain, or one of them. */
export type ChainPick = 'all' | (string & {})

/**
 * What trades on the connected chains, most traded first.
 *
 * One chain picked is one request rather than one per chain: the listings
 * share a metered budget with every other on-chain panel on the board.
 */
export function useOnchainPairs(
  pick: ChainPick,
  enabled: boolean,
): {
  chains: Array<DexChainRow>
  /** `pick`, unless that chain's connector is gone. */
  picked: ChainPick
  pairs: Array<PairEntry>
  isLoading: boolean
  failed: boolean
  retry: () => void
} {
  const rows = useDexChains()
  const chains = useMemo(() => rows.filter((row) => row.connected), [rows])
  const picked = chains.some((chain) => chain.market === pick) ? pick : 'all'
  const markets = useMemo(
    () => (picked === 'all' ? chains.map((chain) => chain.market) : [picked]),
    [chains, picked],
  )

  const listings = usePoolListings(markets, enabled)
  const pairs = useMemo(() => onchainPairs(listings.pools), [listings.pools])

  return {
    chains,
    picked,
    pairs,
    isLoading: listings.isLoading,
    failed: listings.error !== null,
    retry: listings.retry,
  }
}
