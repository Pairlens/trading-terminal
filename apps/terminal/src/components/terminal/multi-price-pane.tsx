// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One pair, every venue we can reach, side by side.
 *
 * The pane exists to answer two questions a single-venue chart cannot: where
 * is this pair cheapest right now, and is the gap between two venues wide
 * enough to be worth crossing. So the default order is by price rather than
 * by venue — the row that moves to the top IS the answer — and the ranking
 * column measures every venue against the cheapest rather than against some
 * average nobody trades at.
 *
 * Which venues appear follows the same rules as the venue picker in the top
 * bar, because a pane that quoted venues the picker refuses would be offering
 * prices the user cannot act on:
 *  - only venues sharing an asset class with the charted one (a CEX spot pair
 *    is not quoted against a Solana AMM, and vice versa),
 *  - the four CORS-closed venues are listed but never subscribed in a browser,
 *    carrying the same Desktop mark the picker uses,
 *  - a venue that does not list the pair, or does not serve this country,
 *    says so instead of spinning.
 */
import { memo, useCallback, useMemo, useState } from 'react'
import { ArrowRight, ArrowUpDown, Monitor, Pause, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import { usePanePair } from '@pairlens/plugin-sdk'
import type { ArbEdge, SpreadSummary } from '@/lib/venue-spread'
import type { MarketOption } from '@/hooks/use-available-markets'
import type { VenueQuote } from '@/hooks/use-venue-quotes'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useVenueQuotes } from '@/hooks/use-venue-quotes'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { usePriceTick } from '@/hooks/use-price-tick'
import { findArbEdge, premiumPct, summarizeQuotes } from '@/lib/venue-spread'
import { formatBookPrice } from '@/lib/format-price'
import { useSwitchVenue } from '@/hooks/use-switch-venue'
import { DesktopDownloadDialog } from '@/components/feedback/desktop-download-dialog'
import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import { PaneHeaderSlot } from '@/components/layout/pane-header-slot'
import {
  PANE_COLUMN_HEADER,
  PANE_FOOTNOTE,
} from '@/components/panes/pane-primitives'
import { formatMove, moveClass } from '@/lib/format-move'

type SortMode = 'price' | 'venue'

// Three tiers, because a pane column can be dragged to any width and the
// fixed tracks alone outgrow it: venue + price is the floor (at 11rem the
// three-column version left the venue track at zero and the name vanished
// entirely), the premium joins at 16rem, and 24h at 24rem. Every column past
// the floor is a comparison the order of the rows already makes, so dropping
// them costs emphasis rather than meaning.
const VENUE_GRID =
  'grid grid-cols-[minmax(0,1fr)_5.25rem] items-center gap-2 @min-[16rem]/pane:grid-cols-[minmax(0,1fr)_5.5rem_4rem] @min-[24rem]/pane:grid-cols-[minmax(0,1fr)_5.75rem_4.25rem_4.25rem]'

export function MultiPricePane() {
  const activePair = usePanePair()

  if (!activePair) return <PanePairPicker />

  return (
    <MultiPricePaneInner
      market={activePair.market}
      pairKey={activePair.pairKey}
    />
  )
}

function MultiPricePaneInner({
  market,
  pairKey,
}: {
  market: string
  pairKey: string
}) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  const switchVenue = useSwitchVenue()
  const [live, setLive] = useState(true)
  const [sortMode, setSortMode] = usePersistedState<SortMode>(
    'multiPrice.sort',
    'price',
  )
  const [downloadOpen, setDownloadOpen] = useState(false)

  // Comparable venues: those sharing an asset class with the charted one.
  // Quoting a Solana pool against Kraken's spot book would be comparing two
  // different instruments that happen to share a ticker.
  const comparable = useMemo(() => {
    const current = markets.find((m) => m.value === market)
    const classes = new Set(current?.assetClasses ?? [])
    if (classes.size === 0) return markets
    return markets.filter((m) =>
      m.assetClasses.some((assetClass) => classes.has(assetClass)),
    )
  }, [markets, market])

  const quotes = useVenueQuotes({ pairKey, markets: comparable, enabled: live })

  // A stale quote still gets a row — the number is real, and knowing a thin
  // venue last printed 0.8% away is worth seeing. It must NOT rank, though:
  // the cheapest price on the board is a recommendation, and crowning one
  // that stopped updating a minute and a half ago points at a fill that may
  // no longer exist. Measured on BTC-USDT, where Upbit's thin USDT book sat
  // "Best" at 64,352 while every live venue traded 64,8xx.
  const fresh = useMemo(
    () => quotes.filter((q) => q.status === 'live'),
    [quotes],
  )
  const summary = useMemo(() => summarizeQuotes(fresh), [fresh])
  const arb = useMemo(() => findArbEdge(fresh), [fresh])

  const optionByMarket = useMemo(() => {
    const map = new Map<string, MarketOption>()
    for (const option of comparable) map.set(option.value, option)
    return map
  }, [comparable])
  const labelFor = (venue: string) => optionByMarket.get(venue)?.label ?? venue

  // Live prices first (cheapest at the top), then prices at venues that are
  // closed where they live, then prices that have gone stale, then everything still waiting, then the definite "not here"
  // answers — so the actionable part of the board is always the top of it.
  // Ties break on venue id, and a re-sort never shuffles two equal prices.
  const rows = useMemo(() => {
    const ordered = [...quotes]
    if (sortMode === 'price') {
      ordered.sort((a, b) => {
        const bucketDelta = priceBucket(a) - priceBucket(b)
        if (bucketDelta !== 0) return bucketDelta
        if (a.last !== null && b.last !== null && a.last !== b.last) {
          return a.last - b.last
        }
        return (
          rankUnpriced(a) - rankUnpriced(b) || a.market.localeCompare(b.market)
        )
      })
    }
    return ordered
  }, [quotes, sortMode])

  if (comparable.length === 0) {
    return (
      <p className="flex h-full items-center justify-center px-4 text-center text-[13px] text-muted-foreground">
        {t('multiPrice.noVenues')}
      </p>
    )
  }

  const LiveIcon = live ? Pause : Play

  return (
    // Beside each other once the panel is wide: the answer on the left, the
    // board it was read off on the right.
    <div className="flex h-full min-h-0 flex-col @min-[720px]/pane:grid @min-[720px]/pane:grid-cols-[minmax(240px,2fr)_5fr] @min-[720px]/pane:gap-x-10">
      <PaneHeaderSlot>
        <span className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            className="flex min-w-0 cursor-pointer items-center gap-1 rounded-[6px] text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
            title={t('multiPrice.sortBy')}
            onClick={() =>
              setSortMode(sortMode === 'price' ? 'venue' : 'price')
            }
          >
            <span className="truncate">
              {sortMode === 'price'
                ? t('multiPrice.sortedByPrice')
                : t('multiPrice.sortedByVenue')}
            </span>
            <ArrowUpDown className="size-3 shrink-0" />
          </button>
          <button
            type="button"
            className="shrink-0 cursor-pointer rounded-[6px] text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
            aria-label={live ? t('multiPrice.pause') : t('multiPrice.resume')}
            title={live ? t('multiPrice.pause') : t('multiPrice.resume')}
            onClick={() => setLive((prev) => !prev)}
          >
            <LiveIcon className="size-3.5" />
          </button>
        </span>
      </PaneHeaderSlot>

      <Answer
        arb={arb}
        labelFor={labelFor}
        summary={summary}
        total={quotes.length}
      />

      <div className="flex min-h-0 flex-1 flex-col">
        <div className={cn('shrink-0 pb-1', PANE_COLUMN_HEADER, VENUE_GRID)}>
          <span className="truncate">{t('multiPrice.venue')}</span>
          <span className="text-right">{t('terminal.columns.price')}</span>
          <span className="hidden truncate text-right @min-[16rem]/pane:inline">
            {t('multiPrice.vsBest')}
          </span>
          <span className="hidden text-right @min-[24rem]/pane:inline">
            {t('multiPrice.change24h')}
          </span>
        </div>

        <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
          {rows.map((quote) => (
            <VenueRow
              key={quote.market}
              quote={quote}
              option={optionByMarket.get(quote.market)}
              isCharted={quote.market === market}
              isBest={
                summary.pricedCount > 1 && summary.low?.market === quote.market
              }
              reference={summary.low?.price ?? null}
              onSelect={switchVenue}
              onWantDesktop={() => setDownloadOpen(true)}
            />
          ))}
        </div>
      </div>

      <DesktopDownloadDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        scene="venues"
      />
    </div>
  )
}

/**
 * How far apart the venues are, and between which two. A row of the table can
 * only say where it stands; this is the sentence the table is read for.
 */
function Answer({
  summary,
  arb,
  total,
  labelFor,
}: {
  summary: SpreadSummary
  arb: ArbEdge | null
  total: number
  labelFor: (venue: string) => string
}) {
  const { t } = useTranslation()
  const compared = summary.pricedCount > 1

  return (
    <div className="flex shrink-0 flex-col gap-2 pb-3 @min-[720px]/pane:pb-0">
      <div className="flex items-center gap-3 @min-[720px]/pane:flex-col @min-[720px]/pane:items-start @min-[720px]/pane:gap-2">
        <span
          className={cn(
            'font-display text-[26px] leading-none font-semibold tracking-[-0.045em] tabular-nums @min-[720px]/pane:text-[52px]',
            !compared && 'text-muted-foreground/40',
          )}
        >
          {compared ? `${summary.spreadPct.toFixed(2)}%` : '--'}
        </span>
        <p className="min-w-0 text-[12.5px] leading-[1.3] text-balance">
          {compared && (
            <span className="block font-medium">
              {t('multiPrice.spreadTooltip', {
                low: labelFor(summary.low?.market ?? ''),
                high: labelFor(summary.high?.market ?? ''),
              })}
            </span>
          )}
          <span className="block text-muted-foreground">
            {t('multiPrice.quoting', { priced: summary.pricedCount, total })}
          </span>
        </p>
      </div>

      {/* The executable spread, when two venues publish real books. Gross of
          fees and transfer time, which the line under it says out loud: a
          number this suggestive has to carry its own caveat. */}
      {arb && arb.edgePct > 0 && (
        <Tooltip>
          <TooltipTrigger
            render={
              <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 rounded-chip bg-up-wash px-2.5 py-1.5 text-[12.5px] leading-[1.35]" />
            }
          >
            {/* The venue rides inside the phrase rather than being glued to
                the front of it — "Buy on Binance" and "Binance borsasından
                al" are not the same word order. */}
            <span>
              {t('multiPrice.buyAt', { venue: labelFor(arb.buyMarket) })}{' '}
              <span className="font-mono text-xs tabular-nums">
                {formatBookPrice(arb.buyAsk)}
              </span>
            </span>
            <ArrowRight className="size-3 shrink-0 text-muted-foreground" />
            <span>
              {t('multiPrice.sellAt', { venue: labelFor(arb.sellMarket) })}{' '}
              <span className="font-mono text-xs tabular-nums">
                {formatBookPrice(arb.sellBid)}
              </span>
            </span>
            <span className="ml-auto font-mono text-xs font-semibold text-up-text tabular-nums">
              +{arb.edgePct.toFixed(3)}%
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">
            {t('multiPrice.edgeTooltip')}
          </TooltipContent>
        </Tooltip>
      )}

      {/* Every number in this pane is gross, and the gaps it surfaces are
          routinely smaller than a taker fee — a 0.05% venue premium is inside
          what most venues charge to cross. So the caveat is always on screen
          rather than on the strip above it: it applies to the whole board,
          including the ordinary case where there is no crossing edge and
          someone is simply picking where to buy. */}
      <Tooltip>
        <TooltipTrigger
          render={
            <p className={cn('w-fit text-left text-pretty', PANE_FOOTNOTE)} />
          }
        >
          {t('multiPrice.feesFooter')}
        </TooltipTrigger>
        <TooltipContent className="max-w-72">
          {t('multiPrice.feesTooltip')}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

/** Live prices, then the ones that do not count, then no price at all. */
function priceBucket(quote: VenueQuote): number {
  if (quote.last === null) return 4
  switch (quote.status) {
    case 'live':
      return 0
    case 'closed':
      return 1
    case 'stray':
      return 3
    default:
      return 2
  }
}

/**
 * Order among the venues that have no price: still-connecting ones above the
 * settled answers, so the bottom of the list is the part that will not change.
 */
function rankUnpriced(quote: VenueQuote): number {
  switch (quote.status) {
    case 'no-data':
      return 1
    case 'unlisted':
      return 2
    case 'refused':
      return 3
    case 'desktop-only':
      return 4
    default:
      return 0
  }
}

const VenueRow = memo(function VenueRow({
  quote,
  option,
  isCharted,
  isBest,
  reference,
  onSelect,
  onWantDesktop,
}: {
  quote: VenueQuote
  option: MarketOption | undefined
  isCharted: boolean
  isBest: boolean
  /** Cheapest venue's price — what the premium column measures against. */
  reference: number | null
  onSelect: (market: string) => void
  onWantDesktop: () => void
}) {
  const { t } = useTranslation()
  const label = option?.label ?? quote.market
  // Off the published price rather than the raw socket, so the flash runs at
  // the pane's cadence instead of the venue's.
  const direction = usePriceTick(quote.last)

  const counts = quote.status === 'live'
  const premium = premiumPct(quote.last, reference)
  const unreachable = quote.status === 'desktop-only'
  const closed = quote.status === 'closed'
  // A venue that does not carry the pair is not somewhere to chart it: the
  // click would land on an empty chart, which is a worse answer than the row
  // already gives.
  const absent = quote.status === 'unlisted' || quote.status === 'refused'
  const handleActivate = useCallback(() => {
    if (unreachable) {
      onWantDesktop()
      return
    }
    if (absent) return
    onSelect(quote.market)
  }, [unreachable, absent, onWantDesktop, onSelect, quote.market])

  return (
    <button
      type="button"
      onClick={handleActivate}
      disabled={absent}
      title={
        unreachable
          ? t('multiPrice.desktopOnlyRow', { venue: label })
          : quote.status === 'refused'
            ? t('layout.venueCheck.blocked', { venue: label })
            : absent
              ? t('multiPrice.notListed')
              : closed
                ? t('venueClosed.title', { venue: label })
                : t('multiPrice.switchTo', { venue: label })
      }
      className={cn(
        '-mx-2 h-7 w-[calc(100%+16px)] rounded-pick px-2 text-left text-[13px] transition-colors',
        !absent && 'cursor-pointer hover:bg-well',
        VENUE_GRID,
        isCharted && 'bg-well',
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        {option?.iconUrl && (
          <img
            src={option.iconUrl}
            alt=""
            className={cn(
              'size-4 shrink-0 rounded-[4px]',
              (unreachable || closed) && 'opacity-40 grayscale',
            )}
          />
        )}
        <span
          className={cn(
            'truncate font-medium',
            (closed || quote.last === null) && 'text-muted-foreground',
          )}
        >
          {label}
        </span>
        {/* Freshness markers yield the row's width to the venue name below
            20rem: the name is what the row is for. */}
        {quote.status === 'stale' && (
          <span className="hidden shrink-0 text-xs text-muted-foreground @min-[20rem]/pane:inline">
            {t('multiPrice.stale')}
          </span>
        )}
        {closed && (
          <span className="hidden min-w-0 shrink-[9] truncate text-xs text-muted-foreground @min-[20rem]/pane:inline">
            {t('venueClosed.badge')}
          </span>
        )}
        {/* A price that came from the 60s REST snapshot rather than the
            socket is real but not live, and the pane must not imply
            otherwise. */}
        {quote.fromSnapshot && counts && quote.last !== null && (
          <span className="hidden shrink-0 text-xs text-muted-foreground @min-[20rem]/pane:inline">
            {t('multiPrice.delayed')}
          </span>
        )}
      </span>

      {quote.last === null ? (
        <span className="col-[2/-1] justify-self-end truncate text-xs text-muted-foreground">
          <VenueBlank status={quote.status} />
        </span>
      ) : (
        <>
          <span
            className={cn(
              'tick-cell justify-self-end font-mono text-xs tabular-nums',
              direction === 'up'
                ? 'tick-up text-up'
                : direction === 'down'
                  ? 'tick-down text-down'
                  : counts
                    ? 'text-foreground'
                    : 'text-muted-foreground',
            )}
          >
            {formatBookPrice(quote.last)}
          </span>

          {/* Premium over the cheapest LIVE venue. Usually positive, since the
              reference is the minimum, but a price that does not count is
              left out of that reference and can sit below it, so the sign is
              written rather than assumed. */}
          <span
            className={cn(
              'hidden justify-self-end font-mono text-xs tabular-nums @min-[16rem]/pane:inline',
              isBest
                ? 'font-sans font-semibold text-up-text'
                : counts && premium !== null && premium > 0
                  ? 'text-down'
                  : 'text-muted-foreground',
            )}
          >
            {isBest
              ? t('multiPrice.best')
              : premium === null
                ? '--'
                : `${premium >= 0 ? '+' : '−'}${Math.abs(premium).toFixed(2)}%`}
          </span>

          <span
            className={cn(
              'hidden justify-self-end font-mono text-xs tabular-nums @min-[24rem]/pane:inline',
              counts
                ? moveClass(quote.change24h ?? 0)
                : 'text-muted-foreground',
            )}
          >
            {quote.change24h == null ? '--' : formatMove(quote.change24h)}
          </span>
        </>
      )}
    </button>
  )
})

/** What stands in for a price, worded by why there isn't one. */
function VenueBlank({ status }: { status: VenueQuote['status'] }) {
  const { t } = useTranslation()

  switch (status) {
    case 'desktop-only':
      return (
        <span className="inline-flex items-center gap-1">
          <Monitor className="size-3" />
          {t('multiPrice.desktop')}
        </span>
      )
    case 'refused':
      return t('multiPrice.notHere')
    case 'unlisted':
      return t('multiPrice.notListed')
    case 'no-data':
      return t('multiPrice.quiet')
    default:
      return (
        <span className="inline-block h-3 w-14 animate-pulse rounded bg-well align-middle" />
      )
  }
}
