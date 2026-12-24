// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The chain rail: which chain the rest of the board is looking at.
 *
 * NFT data is chain-scoped at the provider, so this is not a filter over one
 * result set the way a category rail is: it is the argument every other pane
 * on the board passes. Picking Base re-asks for rankings, movers, mints and
 * the tape.
 *
 * The rows come off the installed manifests rather than a fetch, which is what
 * lets the rail be complete on the first frame. A provider that declares `*`
 * names no chains at all, and a rail that went blank on the most capable
 * provider would be exactly backwards, so that case falls back to every chain
 * the terminal knows.
 *
 * The volume share beside each row is the market overview's own `chainShare`,
 * and it is the cheap read: one market-wide request the overview strip is
 * already making, not a per-chain sweep. Where the provider does not publish
 * it the column simply is not drawn, rather than being invented from the
 * rankings page the rail happens to have.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Gem } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { NFT_CHAINS } from '@pairlens/shared/nft-types'
import {
  NftPaneFallback,
  formatNftShare,
  nftChainIcon,
  nftChainLabelKey,
  nftPanePhase,
} from './nft-pane-primitives'
import type { NftChain } from '@pairlens/shared/nft-types'

import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { useNftChains, useNftOverview } from '@/hooks/use-nft-market'
import {
  useNftChainFilter,
  useNftFilterStore,
} from '@/lib/nft/discovery-filter-store'

export function NftChainsPane() {
  const { t } = useTranslation()
  const served = useNftChains()
  const chain = useNftChainFilter()
  const setChain = useNftFilterStore((s) => s.setChain)
  const { overview, ...status } = useNftOverview()

  /**
   * Declared order, not manifest order: two providers listing the same chains
   * in different orders must not reshuffle the rail when one of them is
   * enabled.
   */
  const chains = useMemo(() => {
    if (served.length === 0) return NFT_CHAINS
    const declared = new Set<NftChain>(served)
    return NFT_CHAINS.filter((c) => declared.has(c))
  }, [served])

  const shares = useMemo(() => {
    const map = new Map<NftChain, number>()
    for (const entry of overview?.chainShare ?? [])
      map.set(entry.chain, entry.share)
    return map
  }, [overview])

  const phase = nftPanePhase(
    // The rows themselves never fail: they are read off the manifests. Only
    // the share column is fetched, and it degrades to blank rather than
    // emptying a rail the board depends on.
    { ...status, error: null, isLoading: false },
    chains.length > 0,
  )

  if (phase !== 'ready') {
    return (
      <NftPaneFallback
        emptyBody={t('nftChains.emptyBody')}
        emptyTitle={t('nftChains.emptyTitle')}
        icon={Gem}
        phase={phase}
        status={status}
      />
    )
  }

  // The names never wait for the shares, and a share that turns out not to be
  // published leaves no hole behind: the rail is complete without the column.
  return (
    <div className="h-full overflow-y-auto">
      {shares.size > 0 && (
        <PaneHeaderMetric>{t('nftChains.subtitleShare')}</PaneHeaderMetric>
      )}
      <div className="grid grid-cols-1 gap-px @min-[420px]/pane:grid-cols-2 @min-[760px]/pane:grid-cols-3">
        {chains.map((row) => (
          <ChainRow
            chain={row}
            key={row}
            onSelect={() => setChain(row)}
            selected={row === chain}
            share={shares.get(row) ?? null}
          />
        ))}
      </div>
    </div>
  )
}

function ChainRow({
  chain,
  onSelect,
  selected,
  share,
}: {
  chain: NftChain
  onSelect: () => void
  selected: boolean
  share: number | null
}) {
  const { t } = useTranslation()

  return (
    <button
      aria-pressed={selected}
      className={cn(
        'flex h-[38px] w-full cursor-pointer items-center gap-2.5 rounded-chip px-2 text-left text-sm font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        selected
          ? 'bg-raised'
          : 'text-muted-foreground hover:bg-well hover:text-foreground',
      )}
      onClick={onSelect}
      type="button"
    >
      <img
        alt=""
        className="size-[22px] shrink-0 rounded-full"
        src={nftChainIcon(chain)}
      />
      <span className="min-w-0 flex-1 truncate">
        {t(nftChainLabelKey(chain))}
      </span>
      {share !== null && (
        <span className="shrink-0 font-mono text-xs font-medium tabular-nums">
          {formatNftShare(share)}
        </span>
      )}
    </button>
  )
}
