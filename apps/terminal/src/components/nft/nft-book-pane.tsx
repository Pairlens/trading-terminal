// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The claim this whole asset class is built on: a collection is a market with a
 * bid, an ask and a tape, and here is its book.
 *
 * Every NFT site draws the ask side as a shopping grid, which hides the only
 * two numbers a trader wants: how much is really offered above the floor, and
 * how much is really bid below it. Both are here, on one price axis, with
 * cumulative depth behind the rows exactly as the CEX book draws it.
 *
 * The two sides are not symmetric, and the pane does not pretend they are.
 *
 * An ask is ONE token. A buyer sweeping the floor is buying specific token ids
 * and inheriting their rarity, so every ask rung names the token and its rank:
 * aggregating them into "4 at 12.1 ETH" would hide the trade. A bid genuinely
 * aggregates, because a collection offer for any 5 tokens at 11.8 is five units
 * of executable size at one price. That asymmetry is why an NFT bid side is a
 * real depth curve and the ask side is a queue.
 *
 * Both sides arrive in one read, stamped with `asOfMs`. Fetching them
 * separately would let a withdrawn bid and a stale ask render a crossed book
 * that never existed, and the freshness stamp is printed rather than implied,
 * because a twenty-second-old book and a five-minute-old one are different
 * instruments to hit.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen } from 'lucide-react'

import { cn } from '@pairlens/ui'

import type {
  NftBook,
  NftChain,
  NftListing,
  NftMarketplace,
  NftOffer,
} from '@pairlens/shared/nft-types'
import {
  PANE_COLUMN_HEADER,
  PANE_FOOTNOTE,
  PaneEmpty,
} from '@/components/panes/pane-primitives'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import {
  NftErrorBanner,
  NftPaneFallback,
  NftThumbnail,
  nftMarketplaceLabelKey,
  nftPanePhase,
} from '@/components/nft/nft-pane-primitives'
import {
  soleVenue,
  useNftPictures,
  useVenueNote,
} from '@/components/nft/nft-rows'
import { NftLoadingRows } from '@/components/nft/nft-board-skeletons'
import { useNftPaneTarget } from '@/components/nft/nft-board-target'
import { useNftBook } from '@/hooks/use-nft-market'
import { useFittingRows } from '@/hooks/use-room'
import {
  magnitudeFillColor,
  magnitudeIntensity,
} from '@/components/terminal/magnitude-intensity'
import { track } from '@/lib/analytics-events'
import { formatNftCount, formatNftPrice, formatTokenId } from '@/lib/nft/format'
import { useNftSelect } from '@/lib/nft/navigate'
import { formatRelativeTime } from '@/lib/format-time'

/** Rungs drawn per side. Deeper than this is scroll, not information. */
const MAX_RUNGS = 20
const RUNG_HEIGHT = 19

export function NftBookPane() {
  const { t } = useTranslation()
  const target = useNftPaneTarget()

  if (!target) {
    return (
      <PaneEmpty
        body={t('nftBook.noPairBody')}
        icon={BookOpen}
        title={t('nftBook.noPairTitle')}
      />
    )
  }

  return <NftBookInner chain={target.chain} contract={target.contract} />
}

type Rung = {
  price: number
  cumulative: number
  /** This rung's own size, which sets the tint. Always 1 on the ask side. */
  quantity: number
}

type AskRung = Rung & { listing: NftListing }
type BidRung = Rung & { offer: NftOffer }

function NftBookInner({
  chain,
  contract,
}: {
  chain: NftChain
  contract: string
}) {
  const { t } = useTranslation()
  const select = useNftSelect()
  const pictures = useNftPictures(chain, contract)
  // Both halves are the same height, so one is measured for the two of them.
  const [roomRef, fitting] = useFittingRows(RUNG_HEIGHT)
  const shown = Math.max(1, fitting)
  const { book, ...status } = useNftBook(chain, contract)
  const hasRows = Boolean(book && (book.asks.length || book.bids.length))
  const phase = nftPanePhase(status, hasRows)

  const ladder = useMemo(() => buildLadder(book), [book])

  if (phase === 'loading') {
    return (
      <NftLoadingRows
        cells={['w-14', 'w-16']}
        label={t('nftBook.loadingLabel')}
        rows={10}
        template="grid-cols-[1fr_auto]"
      />
    )
  }

  if (phase !== 'ready' || !book || !ladder) {
    return (
      <NftPaneFallback
        emptyBody={t('nftBook.emptyBody')}
        emptyTitle={t('nftBook.emptyTitle')}
        offersOf={contract}
        icon={BookOpen}
        phase={phase}
        status={status}
      />
    )
  }

  const { asks, bids, maxCumulative, reference } = ladder
  const bestAsk = asks.length ? asks[asks.length - 1].price : null
  const bestBid = bids.length ? bids[0].price : null
  const mid =
    bestAsk !== null && bestBid !== null ? (bestAsk + bestBid) / 2 : null
  const spread = bestAsk !== null && bestBid !== null ? bestAsk - bestBid : null

  const showRank = asks.some((rung) => rung.listing.rarityRank != null)
  const venue = soleVenue([
    ...asks.map((rung) => rung.listing),
    ...bids.map((rung) => rung.offer),
  ])
  const columns = cn(
    'grid items-center gap-x-2',
    showRank && !venue
      ? 'grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_44px_58px]'
      : showRank
        ? 'grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_44px]'
        : !venue
          ? 'grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_58px]'
          : 'grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)]',
  )
  const row = { columns, maxCumulative, reference, showRank, venue }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {t('nftBook.asOf', { when: formatRelativeTime(book.asOfMs) })}
      </PaneHeaderMetric>

      <div className={cn('shrink-0 pb-1', PANE_COLUMN_HEADER, columns)}>
        <span className="truncate">
          {t('nftBook.columns.priceIn', { currency: book.priceCurrency })}
        </span>
        <span className="text-right">{t('nftBook.columns.item')}</span>
        {showRank && (
          <span className="text-right">{t('nftBook.columns.rank')}</span>
        )}
        {!venue && (
          <span className="text-right">{t('nftBook.columns.venue')}</span>
        )}
      </div>

      {/* Two halves that meet in the middle, whatever the height: asks descend
          to the mid, so what is cut off when there is no room is always the
          far end of a side and never its best price. */}
      <div
        className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden"
        ref={roomRef}
      >
        {asks.slice(-shown).map((rung) => (
          <BookRow
            {...row}
            imageUrl={
              rung.listing.imageUrl ?? pictures.get(rung.listing.tokenId)
            }
            key={`${rung.listing.tokenId}-${rung.listing.orderId ?? rung.price}`}
            onClick={() => {
              track('nft_ladder_engaged', { side: 'ask' })
              select({ chain, contract, tokenId: rung.listing.tokenId })
            }}
            rung={rung}
            side="ask"
          />
        ))}
      </div>

      <p className="flex h-[30px] shrink-0 items-baseline gap-2 pt-1.5">
        <span className="font-display text-[19px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
          {formatNftPrice(mid ?? bestAsk ?? bestBid)}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {spread === null || mid === null || mid <= 0
            ? t(bestAsk !== null ? 'nftBook.noBids' : 'nftBook.noAsks')
            : t('nftBook.between', {
                amount: formatNftPrice(spread),
                percent: ((spread / mid) * 100).toFixed(1),
              })}
        </span>
      </p>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {bids.slice(0, shown).map((rung) => (
          <BookRow
            {...row}
            key={`${rung.price}-${rung.offer.orderId ?? rung.offer.marketplace}`}
            rung={rung}
            side="bid"
          />
        ))}
      </div>

      <p className={cn('shrink-0 truncate pt-1.5', PANE_FOOTNOTE)}>
        <VenueNote
          text={t('nftBook.depthSummary', {
            asks: asks.length,
            bids: bids.reduce((sum, r) => sum + r.quantity, 0),
          })}
          venue={venue}
        />
      </p>

      <NftErrorBanner phase={phase} status={status} />
    </div>
  )
}

function VenueNote({
  text,
  venue,
}: {
  text: string
  venue: NftMarketplace | null
}) {
  const note = useVenueNote(venue)
  return <>{note ? `${text}. ${note}` : text}</>
}

/**
 * Both sides, cumulated, capped, and sharing one depth scale.
 *
 * One scale rather than two is the whole point: a bar that is full on each side
 * says the sides are equal, and on an NFT book they almost never are. Fifty
 * listings above a floor that three wallets are bidding under is exactly the
 * imbalance a trader is looking for, and per-side normalisation erases it.
 */
function buildLadder(book: NftBook | null): {
  asks: Array<AskRung>
  bids: Array<BidRung>
  maxCumulative: number
  reference: number
} | null {
  if (!book) return null

  const sortedAsks = [...book.asks]
    .filter((a) => Number.isFinite(a.price))
    .sort((a, b) => a.price - b.price)
    .slice(0, MAX_RUNGS)
  const sortedBids = [...book.bids]
    .filter((b) => Number.isFinite(b.price))
    .sort((a, b) => b.price - a.price)
    .slice(0, MAX_RUNGS)

  let askCumulative = 0
  const asks: Array<AskRung> = sortedAsks.map((listing) => {
    askCumulative += 1
    return {
      price: listing.price,
      cumulative: askCumulative,
      quantity: 1,
      listing,
    }
  })

  let bidCumulative = 0
  const bids: Array<BidRung> = sortedBids.map((offer) => {
    const quantity = Math.max(1, Math.round(offer.quantity || 1))
    bidCumulative += quantity
    return { price: offer.price, cumulative: bidCumulative, quantity, offer }
  })

  const maxCumulative = Math.max(askCumulative, bidCumulative, 1)
  // The tint reads a rung's OWN size against the biggest single rung, so one
  // 40-item collection offer stands out from a wall of ones.
  const reference = Math.max(
    1,
    ...bids.map((b) => b.quantity),
    ...asks.map((a) => a.quantity),
  )

  // Rendered top-down, so asks run from the far side of the book to the mid.
  asks.reverse()
  return { asks, bids, maxCumulative, reference }
}

/**
 * A rung. An ask is one named token, so it opens that token's page; a bid is
 * somebody waiting for any of them, and there is nothing to open.
 */
function BookRow({
  rung,
  side,
  columns,
  maxCumulative,
  reference,
  showRank,
  venue,
  imageUrl,
  onClick,
}: {
  rung: AskRung | BidRung
  side: 'ask' | 'bid'
  columns: string
  maxCumulative: number
  reference: number
  showRank: boolean
  /** The one marketplace the whole book is on; rows name theirs without it. */
  venue: NftMarketplace | null
  imageUrl?: string
  onClick?: () => void
}) {
  const { t } = useTranslation()
  const listing = 'listing' in rung ? rung.listing : null
  const offer = 'offer' in rung ? rung.offer : null
  const marketplace = listing?.marketplace ?? offer?.marketplace ?? 'unknown'
  const wanted = offer?.trait?.value
    ? offer.trait.value
    : offer?.tokenId
      ? formatTokenId(offer.tokenId)
      : t('nftBook.collectionWide')

  const inside = (
    <>
      <span
        aria-hidden="true"
        className="absolute inset-y-px rounded-[4px]"
        style={{
          width: `${(rung.cumulative / maxCumulative) * 100}%`,
          [side === 'bid' ? 'left' : 'right']: -4,
          backgroundColor: magnitudeFillColor(
            side === 'bid' ? 'up' : 'down',
            magnitudeIntensity(rung.quantity, reference),
          ),
          transition: 'width 300ms ease-out, background-color 300ms ease-out',
        }}
      />
      <span
        className={cn(
          'relative z-10 truncate text-left',
          side === 'bid' ? 'text-up' : 'text-down',
        )}
      >
        {formatNftPrice(rung.price)}
      </span>
      {listing ? (
        <span className="relative z-10 flex min-w-0 items-center justify-end gap-1.5">
          <span className="truncate group-hover:underline">
            {formatTokenId(listing.tokenId)}
          </span>
          <NftThumbnail
            className="size-[15px] rounded-[4px]"
            imageUrl={imageUrl}
          />
        </span>
      ) : (
        <span className="relative z-10 truncate text-right">
          {t('nftBook.wants', { count: rung.quantity, what: wanted })}
        </span>
      )}
      {showRank && (
        <span className="relative z-10 truncate text-right text-muted-foreground">
          {listing?.rarityRank != null
            ? formatNftCount(listing.rarityRank)
            : ''}
        </span>
      )}
      {!venue && (
        <span className="relative z-10 truncate text-right text-muted-foreground">
          {t(nftMarketplaceLabelKey(marketplace))}
        </span>
      )}
    </>
  )
  const box = cn(
    'relative w-full shrink-0 font-mono text-xs leading-[19px] tabular-nums',
    columns,
  )

  return onClick ? (
    <button
      className={cn(
        box,
        'group cursor-pointer rounded-[4px] outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
      )}
      onClick={onClick}
      type="button"
    >
      {inside}
    </button>
  ) : (
    <div className={box}>{inside}</div>
  )
}
