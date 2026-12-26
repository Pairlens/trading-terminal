// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The bid side, and the one number a holder can actually sell into.
 *
 * A floor is what somebody is asking. A collection offer is what somebody is
 * PAYING, right now, for any token in the set, and it is the only price on this
 * board a holder can hit without waiting for a buyer. That is why the offers
 * pane exists as its own surface rather than as half of the ladder: the ladder
 * shows the shape of the bid, this shows who is behind it and for how many.
 *
 * Scope is the column people miss. Three offers at the same price mean very
 * different things depending on whether they are collection-wide (any token
 * takes them), trait-scoped (only a Gold Fur does) or token-specific (only
 * #4821 does). Aggregating them into one depth number would be arithmetic on
 * three different instruments, so the scope rides in the row.
 *
 * Highest first. A bid ladder read any other way buries the only bid worth
 * looking at.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Coins } from 'lucide-react'

import { cn } from '@pairlens/ui'

import type { NftChain, NftOffer } from '@pairlens/shared/nft-types'
import { PANE_FOOTNOTE, PaneEmpty } from '@/components/panes/pane-primitives'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import {
  NftErrorBanner,
  NftPaneFallback,
  nftMarketplaceLabelKey,
  nftPanePhase,
} from '@/components/nft/nft-pane-primitives'
import { NftPlainRow, soleVenue, useVenueNote } from '@/components/nft/nft-rows'
import { NftLoadingRows } from '@/components/nft/nft-board-skeletons'
import { useNftPaneTarget } from '@/components/nft/nft-board-target'
import { useNftOffers } from '@/hooks/use-nft-market'
import {
  formatNftCount,
  formatNftPrice,
  formatTokenId,
  shortenAddress,
} from '@/lib/nft/format'
import { formatTimeUntil } from '@/lib/format-time'

export function NftOffersPane() {
  const { t } = useTranslation()
  const target = useNftPaneTarget()

  if (!target) {
    return (
      <PaneEmpty
        body={t('nftOffers.noPairBody')}
        icon={Coins}
        title={t('nftOffers.noPairTitle')}
      />
    )
  }

  return <NftOffersInner chain={target.chain} contract={target.contract} />
}

function NftOffersInner({
  chain,
  contract,
}: {
  chain: NftChain
  contract: string
}) {
  const { t } = useTranslation()
  const { offers, ...status } = useNftOffers(chain, contract)
  const phase = nftPanePhase(status, offers.length > 0)

  const sorted = useMemo(
    () => [...offers].sort((a, b) => b.price - a.price),
    [offers],
  )

  const venue = soleVenue(sorted)
  const venueNote = useVenueNote(venue)

  if (phase === 'loading') {
    return (
      <NftLoadingRows
        cells={['w-14', 'w-8', 'w-14', 'w-16', 'w-10', 'w-14', 'w-10']}
        label={t('nftOffers.loadingLabel')}
        template="grid-cols-[auto_auto_auto_1fr_auto_auto_auto]"
      />
    )
  }

  if (phase !== 'ready') {
    return (
      <NftPaneFallback
        emptyBody={t('nftOffers.emptyBody')}
        emptyTitle={t('nftOffers.emptyTitle')}
        offersOf={contract}
        icon={Coins}
        phase={phase}
        status={status}
      />
    )
  }

  const currency = sorted[0]?.priceCurrency
  const bidTotal = sorted.reduce(
    (sum, offer) => sum + offer.price * Math.max(1, offer.quantity),
    0,
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {t('nftOffers.topBid', {
          price: formatNftPrice(sorted[0]?.price, currency),
        })}
      </PaneHeaderMetric>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {sorted.map((offer, index) => {
          const quantity = Math.max(1, offer.quantity)
          return (
            <NftPlainRow
              detail={offerScope(offer) ?? t('nftOffers.anyItem')}
              key={`${offer.price}-${offer.orderId ?? index}`}
              sub={[
                offer.bidder && shortenAddress(offer.bidder),
                !venue && t(nftMarketplaceLabelKey(offer.marketplace)),
                offer.expiresMs !== undefined &&
                  offer.expiresMs > Date.now() &&
                  formatTimeUntil(offer.expiresMs),
              ]
                .filter(Boolean)
                .join(', ')}
              title={
                <span className="font-mono text-up tabular-nums">
                  {formatNftPrice(offer.price, offer.priceCurrency)}
                </span>
              }
              value={
                quantity > 1
                  ? t('nftOffers.wantsWorth', {
                      count: quantity,
                      shown: formatNftCount(quantity),
                      value: formatNftPrice(
                        offer.price * quantity,
                        offer.priceCurrency,
                      ),
                    })
                  : t('nftOffers.wants', { count: quantity })
              }
            />
          )
        })}
      </div>

      <p className={cn('shrink-0 truncate pt-1.5', PANE_FOOTNOTE)}>
        {[
          t('nftOffers.footnote', {
            value: formatNftPrice(bidTotal, currency),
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

/**
 * One trait, or one token, said in words: it decides whether a holder's own
 * token can take the offer. Null for an offer any of them can take.
 */
function offerScope(offer: NftOffer): string | null {
  if (offer.tokenId) return formatTokenId(offer.tokenId)
  if (offer.trait) return `${offer.trait.key}: ${offer.trait.value}`
  return null
}
