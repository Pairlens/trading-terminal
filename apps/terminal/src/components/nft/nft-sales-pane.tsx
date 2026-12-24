// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The tape, for this collection.
 *
 * Listings say what sellers want and offers say what buyers will pay. Only the
 * tape says what actually cleared, which is why every trading surface in this
 * terminal has one and why an NFT board is no different. The floor can sit at
 * 12 ETH all afternoon with nothing trading under 14; the prints are how you
 * find that out.
 *
 * Newest first, both currencies on the price. An NFT print is denominated in
 * the settlement currency by contract, and a reader comparing today's clears to
 * last month's needs the USD beside it because the settlement currency moved
 * too.
 *
 * Buyer and seller are shown because on a thin collection the same two wallets
 * printing back and forth IS the volume, and a tape that hides the
 * counterparties hides the wash.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { History } from 'lucide-react'

import { cn } from '@pairlens/ui'

import type { NftChain } from '@pairlens/shared/nft-types'
import { PANE_FOOTNOTE, PaneEmpty } from '@/components/panes/pane-primitives'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import {
  NftErrorBanner,
  NftPaneFallback,
  nftMarketplaceLabelKey,
  nftPanePhase,
} from '@/components/nft/nft-pane-primitives'
import { NftTokenRow, soleVenue, useVenueNote } from '@/components/nft/nft-rows'
import { NftLoadingRows } from '@/components/nft/nft-board-skeletons'
import { useNftPaneTarget } from '@/components/nft/nft-board-target'
import { useNftSales } from '@/hooks/use-nft-market'
import {
  formatNftPrice,
  formatNftUsd,
  formatTokenId,
  shortenAddress,
} from '@/lib/nft/format'
import { averageSale } from '@/lib/nft/sales'
import { formatRelativeTime } from '@/lib/format-time'

export function NftSalesPane() {
  const { t } = useTranslation()
  const target = useNftPaneTarget()

  if (!target) {
    return (
      <PaneEmpty
        body={t('nftSales.noPairBody')}
        icon={History}
        title={t('nftSales.noPairTitle')}
      />
    )
  }

  return <NftSalesInner chain={target.chain} contract={target.contract} />
}

function NftSalesInner({
  chain,
  contract,
}: {
  chain: NftChain
  contract: string
}) {
  const { t } = useTranslation()
  const { sales, ...status } = useNftSales(chain, contract)
  const phase = nftPanePhase(status, sales.length > 0)

  const sorted = useMemo(
    () => [...sales].sort((a, b) => b.timestampMs - a.timestampMs),
    [sales],
  )

  const venue = soleVenue(sorted)
  const venueNote = useVenueNote(venue)

  if (phase === 'loading') {
    return (
      <NftLoadingRows
        cells={['w-12', 'w-16', 'w-14', 'w-10', 'w-14', 'w-14']}
        label={t('nftSales.loadingLabel')}
        template="grid-cols-[auto_1fr_auto_auto_auto_auto]"
        thumbnail
      />
    )
  }

  if (phase !== 'ready') {
    return (
      <NftPaneFallback
        emptyBody={t('nftSales.emptyBody')}
        emptyTitle={t('nftSales.emptyTitle')}
        icon={History}
        phase={phase}
        status={status}
      />
    )
  }

  const average = averageSale(sorted)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {t('nftSales.prints', { count: sorted.length })}
      </PaneHeaderMetric>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {sorted.map((sale, index) => {
          const buyer = shortenAddress(sale.buyer)
          const seller = shortenAddress(sale.seller)
          const parties = t('nftSales.parties', { buyer, seller })
          return (
            <NftTokenRow
              chain={chain}
              contract={contract}
              detail={[
                formatRelativeTime(sale.timestampMs),
                !venue && t(nftMarketplaceLabelKey(sale.marketplace)),
              ]
                .filter(Boolean)
                .join(', ')}
              hint={parties}
              imageUrl={sale.imageUrl}
              key={`${sale.txHash ?? sale.tokenId}-${sale.timestampMs}-${index}`}
              middle={parties}
              sub={sale.priceUsd == null ? null : formatNftUsd(sale.priceUsd)}
              title={formatTokenId(sale.tokenId)}
              tokenId={sale.tokenId}
              value={formatNftPrice(sale.price, sale.priceCurrency)}
            />
          )
        })}
      </div>

      <p className={cn('shrink-0 truncate pt-1.5', PANE_FOOTNOTE)}>
        {[
          average &&
            t('nftSales.footnote', {
              count: sorted.length,
              average: formatNftPrice(average.price, average.currency),
            }),
          venueNote,
        ]
          .filter(Boolean)
          .join('. ')}
      </p>

      <NftErrorBanner phase={phase} status={status} />
    </div>
  )
}
