// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Mint watch: collections that were deployed recently and are seeing volume.
 *
 * Its own query rather than a slice of the rankings, because "newest" is a
 * ranking the provider serves and the newest fifty collections and the
 * highest-volume fifty barely overlap: a mint that deployed this morning is
 * nowhere near the volume table, which is the entire point of watching for it.
 *
 * Age is what makes the row readable, and it is the one column the reader
 * cannot infer. Floor and volume beside it answer the follow-up: a collection
 * three hours old with real volume is a mint that landed, and the same age
 * with a floor and no volume is a listing wall nobody has hit.
 */
import { useTranslation } from 'react-i18next'
import { Sparkles } from 'lucide-react'

import {
  NftErrorBanner,
  NftPaneFallback,
  NftSkeletonList,
  NftThumbnail,
  nftPanePhase,
} from './nft-pane-primitives'
import type { NftCollectionSummary } from '@pairlens/shared/nft-types'

import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { SkeletonStatus } from '@/components/panes/pane-skeletons'
import { useNftCollections } from '@/hooks/use-nft-market'
import { useNftChainFilter } from '@/lib/nft/discovery-filter-store'
import {
  formatNftCount,
  formatNftPrice,
  formatNftUsd,
  shortenAddress,
} from '@/lib/nft/format'
import { useNftSelect } from '@/lib/nft/navigate'
import { formatRelativeTime } from '@/lib/format-time'

export function NftMintsPane() {
  const { t } = useTranslation()
  const chain = useNftChainFilter()
  const select = useNftSelect()
  const { collections, ...status } = useNftCollections({
    chain,
    sort: 'newest',
  })
  const phase = nftPanePhase(status, collections.length > 0)

  if (phase !== 'ready' && phase !== 'loading') {
    return (
      <NftPaneFallback
        emptyBody={t('nftMints.emptyBody')}
        emptyTitle={t('nftMints.emptyTitle')}
        icon={Sparkles}
        phase={phase}
        status={status}
      />
    )
  }

  return (
    <div className="flex h-full flex-col">
      <PaneHeaderMetric>{t('nftMints.subtitle')}</PaneHeaderMetric>
      <NftErrorBanner phase={phase} status={status} />

      {phase === 'loading' ? (
        <div aria-busy className="min-h-0 flex-1 overflow-hidden">
          <SkeletonStatus label={t('nftMints.loadingLabel')} />
          <NftSkeletonList rows={8} tall />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-1 gap-x-4 overflow-y-auto @min-[560px]/pane:grid-cols-2 @min-[900px]/pane:grid-cols-3">
          {collections.map((row) => (
            <MintRow
              key={`${row.chain}:${row.contract}`}
              onSelect={() =>
                select({
                  chain: row.chain,
                  contract: row.contract,
                  summary: row,
                })
              }
              row={row}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function MintRow({
  row,
  onSelect,
}: {
  row: NftCollectionSummary
  onSelect: () => void
}) {
  const { t } = useTranslation()
  // Zero is how a provider writes "nothing yet" here, and a price of 0 would
  // say somebody is giving them away.
  const floor = row.floorPrice ? row.floorPrice : null
  const volume = row.volume24h ? row.volume24h : null
  const facts = [
    // A collection with no deploy timestamp is not "new", it is unknown, and
    // dating it from its place in the list would invent a number.
    row.deployedMs == null ? null : formatRelativeTime(row.deployedMs),
    row.totalSupply
      ? t('nftMints.items', {
          count: row.totalSupply,
          value: formatNftCount(row.totalSupply),
        })
      : null,
  ].filter((fact) => fact !== null)

  return (
    <button
      className="flex h-[46px] w-full cursor-pointer items-center gap-2.5 rounded-chip px-1 text-left outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      onClick={onSelect}
      type="button"
    >
      <NftThumbnail className="size-[34px]" imageUrl={row.imageUrl} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] leading-tight font-medium">
          {/^0x[0-9a-f]{40}$/i.test(row.name)
            ? shortenAddress(row.name)
            : row.name}
        </span>
        {facts.length > 0 && (
          <span className="mt-0.5 block truncate text-xs leading-tight text-muted-foreground">
            {facts.join(', ')}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right font-mono text-xs leading-tight tabular-nums">
        {floor !== null && (
          <span className="block font-medium">
            {formatNftPrice(floor, row.priceCurrency)}
          </span>
        )}
        {volume !== null && (
          <span className="mt-0.5 block text-muted-foreground">
            {t('nftMints.traded', {
              value:
                row.volume24hUsd != null
                  ? formatNftUsd(row.volume24hUsd)
                  : formatNftPrice(volume, row.priceCurrency),
            })}
          </span>
        )}
      </span>
    </button>
  )
}
