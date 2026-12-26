// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The ask side, flat.
 *
 * The ladder next door draws the same rows as depth, which answers "how much is
 * offered". This one answers the other half of the question a buyer actually
 * has: WHICH ones. Sweeping the floor of a collection means taking specific
 * tokens with specific ranks off specific venues, and a depth bar cannot carry
 * a thumbnail, a rarity rank and an expiry at once.
 *
 * Cheapest first, always. A listings table sorted any other way is a catalogue,
 * and the floor is the first row by definition.
 *
 * The expiry column is not decoration. A listing that lapses in twenty minutes
 * is not depth a sweep can count on, and every marketplace that publishes one
 * publishes it for that reason.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ListOrdered } from 'lucide-react'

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
import {
  NftTokenRow,
  soleVenue,
  useNftPictures,
  useVenueNote,
} from '@/components/nft/nft-rows'
import { NftLoadingRows } from '@/components/nft/nft-board-skeletons'
import { useNftPaneTarget } from '@/components/nft/nft-board-target'
import { useNftListings } from '@/hooks/use-nft-market'
import {
  formatNftCount,
  formatNftPrice,
  formatNftUsd,
  formatTokenId,
} from '@/lib/nft/format'
import { formatTimeUntil } from '@/lib/format-time'

export function NftListingsPane() {
  const { t } = useTranslation()
  const target = useNftPaneTarget()

  if (!target) {
    return (
      <PaneEmpty
        body={t('nftListings.noPairBody')}
        icon={ListOrdered}
        title={t('nftListings.noPairTitle')}
      />
    )
  }

  return <NftListingsInner chain={target.chain} contract={target.contract} />
}

function NftListingsInner({
  chain,
  contract,
}: {
  chain: NftChain
  contract: string
}) {
  const { t } = useTranslation()
  const { listings, ...status } = useNftListings(chain, contract)
  const phase = nftPanePhase(status, listings.length > 0)

  const sorted = useMemo(
    () => [...listings].sort((a, b) => a.price - b.price),
    [listings],
  )

  const pictures = useNftPictures(chain, contract)
  const venue = soleVenue(sorted)
  const venueNote = useVenueNote(venue)

  if (phase === 'loading') {
    return (
      <NftLoadingRows
        cells={['w-16', 'w-14', 'w-8', 'w-10', 'w-10']}
        label={t('nftListings.loadingLabel')}
        template="grid-cols-[1fr_auto_auto_auto_auto]"
        thumbnail
      />
    )
  }

  if (phase !== 'ready') {
    return (
      <NftPaneFallback
        emptyBody={t('nftListings.emptyBody')}
        emptyTitle={t('nftListings.emptyTitle')}
        offersOf={contract}
        icon={ListOrdered}
        phase={phase}
        status={status}
      />
    )
  }

  const currency = sorted[0]?.priceCurrency

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {t('nftListings.count', { count: sorted.length })}
      </PaneHeaderMetric>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {sorted.map((listing, index) => (
          <NftTokenRow
            chain={chain}
            contract={contract}
            detail={[
              listing.rarityRank != null &&
                t('nft.rank', { rank: formatNftCount(listing.rarityRank) }),
              !venue && t(nftMarketplaceLabelKey(listing.marketplace)),
              listing.expiresMs !== undefined &&
                listing.expiresMs > Date.now() &&
                t('nftListings.until', {
                  when: formatTimeUntil(listing.expiresMs),
                }),
            ]
              .filter(Boolean)
              .join(', ')}
            hint={listing.name}
            imageUrl={listing.imageUrl ?? pictures.get(listing.tokenId)}
            key={`${listing.tokenId}-${listing.orderId ?? index}`}
            sub={
              listing.priceUsd == null ? null : formatNftUsd(listing.priceUsd)
            }
            title={formatTokenId(listing.tokenId)}
            tokenId={listing.tokenId}
            value={formatNftPrice(listing.price, listing.priceCurrency)}
          />
        ))}
      </div>

      <p className={cn('shrink-0 truncate pt-1.5', PANE_FOOTNOTE)}>
        {[
          t('nftListings.footnote', {
            floor: formatNftPrice(sorted[0]?.price, currency),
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
