// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The market-wide tape: every sale on the chain, newest first, above a size.
 *
 * The threshold is the whole pane. An unfiltered NFT tape is thousands of
 * sub-hundred-dollar prints an hour and reads as static; the same feed above
 * fifty thousand dollars is a short list of decisions somebody thought about,
 * which is the only version of this feed worth a pane on a board. So the size
 * floor is a control rather than a constant, and it is sent to the provider
 * rather than applied here: filtering client-side would page fifty dust prints
 * to show none of them.
 *
 * Prices are the collection's own settlement currency with the USD conversion
 * under it, in that order. A whale print is compared against a floor, and
 * floors are quoted in ETH or SOL by every venue that publishes one.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Receipt } from 'lucide-react'

import { cn } from '@pairlens/ui'
import {
  NftErrorBanner,
  NftMarketplaceBadge,
  NftPaneFallback,
  NftSkeletonList,
  NftThumbnail,
  nftPanePhase,
} from './nft-pane-primitives'
import type { NftChain, NftSale } from '@pairlens/shared/nft-types'

import { PICK, PICK_ON } from '@/components/chrome/picks'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { SkeletonStatus } from '@/components/panes/pane-skeletons'
import { useNftSales } from '@/hooks/use-nft-market'
import { useNftChainFilter } from '@/lib/nft/discovery-filter-store'
import {
  formatNftPrice,
  formatNftUsd,
  formatTokenId,
  shortenAddress,
} from '@/lib/nft/format'
import { useNftSelect } from '@/lib/nft/navigate'
import { formatRelativeTime } from '@/lib/format-time'

/** Prints held. Deeper than the pane shows without a scroll. */
const TAPE_LIMIT = 60

/**
 * The size floors on offer. Zero is every print the provider will serve, and
 * it is offered because on a quiet chain the whale filter empties the pane and
 * the reader needs a way to see that the feed itself is alive.
 */
const THRESHOLDS: ReadonlyArray<number> = [0, 10_000, 100_000, 1_000_000]

export function NftTapePane() {
  const { t } = useTranslation()
  const chain = useNftChainFilter()
  const [minPriceUsd, setMinPriceUsd] = useState<number>(THRESHOLDS[1])

  const { sales, ...status } = useNftSales(
    chain,
    undefined,
    TAPE_LIMIT,
    true,
    minPriceUsd,
  )

  // Newest first, stated here rather than assumed: providers disagree about
  // the order they serve a tape in, and a feed that is mostly descending is
  // worse than one that is not, because nobody checks.
  const rows = useMemo(
    () => [...sales].sort((a, b) => b.timestampMs - a.timestampMs),
    [sales],
  )

  const phase = nftPanePhase(status, rows.length > 0)

  return (
    <div className="flex h-full flex-col">
      <PaneHeaderMetric>
        {minPriceUsd > 0
          ? t('nftTape.aboveMetric', { value: formatNftUsd(minPriceUsd) })
          : t('nftTape.allMetric')}
      </PaneHeaderMetric>

      <div className="flex shrink-0 flex-wrap items-center gap-0.5 pb-1.5">
        {THRESHOLDS.map((floor) => (
          <button
            aria-pressed={minPriceUsd === floor}
            className={cn(
              PICK,
              'px-2 tabular-nums',
              minPriceUsd === floor && PICK_ON,
            )}
            key={floor}
            onClick={() => setMinPriceUsd(floor)}
            type="button"
          >
            {floor === 0 ? t('nftTape.allSizes') : `${formatNftUsd(floor)}+`}
          </button>
        ))}
      </div>

      <NftErrorBanner phase={phase} status={status} />

      {phase === 'unsupported' || phase === 'needsKey' || phase === 'failed' ? (
        <NftPaneFallback
          emptyBody={t('nftTape.emptyBody')}
          emptyTitle={t('nftTape.emptyTitle')}
          icon={Receipt}
          phase={phase}
          status={status}
        />
      ) : phase === 'empty' ? (
        <NftPaneFallback
          // Nothing above the floor is a fact about the floor, not about the
          // chain, and the way out of it is the control directly above.
          emptyBody={
            minPriceUsd > 0
              ? t('nftTape.belowThresholdBody', {
                  value: formatNftUsd(minPriceUsd),
                })
              : t('nftTape.emptyBody')
          }
          emptyTitle={
            minPriceUsd > 0
              ? t('nftTape.belowThresholdTitle')
              : t('nftTape.emptyTitle')
          }
          icon={Receipt}
          phase={phase}
          status={status}
        />
      ) : (
        <div
          aria-busy={phase === 'loading'}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          {phase === 'loading' ? (
            <>
              <SkeletonStatus label={t('nftTape.loadingLabel')} />
              <NftSkeletonList rows={8} tall />
            </>
          ) : (
            rows.map((sale, index) => (
              <SaleRow
                chain={chain}
                key={`${sale.txHash ?? sale.tokenId}:${sale.timestampMs}:${index}`}
                sale={sale}
              />
            ))
          )}
        </div>
      )}
    </div>
  )
}

/**
 * A print: what sold, for how much, how long ago and where.
 *
 * Who sold it to whom takes its own column once there is one to spare, and is
 * in the row's title until then.
 */
function SaleRow({ chain, sale }: { chain: NftChain; sale: NftSale }) {
  const { t } = useTranslation()
  const select = useNftSelect()
  const name = sale.name ?? formatTokenId(sale.tokenId)
  const numbered = name.startsWith('#') && Boolean(sale.collectionName)
  const parties = `${shortenAddress(sale.seller)} → ${shortenAddress(sale.buyer)}`

  return (
    <button
      className="flex h-[46px] w-full cursor-pointer items-center gap-2.5 rounded-chip px-1 text-left outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default disabled:hover:bg-transparent"
      // A print that does not say which collection it is has nowhere to go.
      disabled={!sale.contract}
      onClick={() =>
        sale.contract &&
        select({
          chain: sale.chain ?? chain,
          contract: sale.contract,
          tokenId: sale.tokenId,
        })
      }
      title={`${t('nftTape.partiesHint')}: ${parties}`}
      type="button"
    >
      <NftThumbnail className="size-[34px]" imageUrl={sale.imageUrl} />
      <span className="min-w-0 flex-1">
        <span className="flex text-[13px] leading-tight font-medium">
          {/* "#8191" alone does not say of what, and the number is the half
              that must survive a narrow pane. */}
          {numbered && (
            <span className="truncate">{sale.collectionName}&nbsp;</span>
          )}
          <span className={numbered ? 'shrink-0' : 'truncate'}>{name}</span>
        </span>
        <span className="mt-0.5 block truncate text-xs leading-tight text-muted-foreground">
          {formatRelativeTime(sale.timestampMs)},{' '}
          <NftMarketplaceBadge marketplace={sale.marketplace} />
        </span>
      </span>
      <span className="hidden shrink-0 font-mono text-xs text-muted-foreground @min-[480px]/pane:block">
        {parties}
      </span>
      <span className="min-w-[88px] shrink-0 text-right font-mono text-xs leading-tight tabular-nums">
        <span className="block font-medium">
          {formatNftPrice(sale.price, sale.priceCurrency)}
        </span>
        {sale.priceUsd != null && (
          <span className="mt-0.5 block text-muted-foreground">
            {formatNftUsd(sale.priceUsd)}
          </span>
        )}
      </span>
    </button>
  )
}
