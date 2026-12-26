// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where to trade what is on the chart: one tile per venue.
 *
 * Venues this build cannot reach are SHOWN and explained rather than filtered
 * out: hiding them makes the product look smaller than it is, and the tile is
 * the way to the page that says why.
 *
 * Venues from another ASSET CLASS are filtered out entirely. "Needs the
 * desktop app" is a venue you could reach elsewhere; a spot exchange under an
 * event contract is not a venue at all for this market, and offering it only
 * bought a dark screen.
 *
 * With one exception, which earns its own block: a spot pair and its linear
 * perpetual are one asset under two ids (`crossClassVenuesFor`). Pressing a
 * perp venue under BTC-USDT moves the pair, the class and the venue in one
 * commit. Two commits would paint a frame of the perps ticket with the spot
 * key still in it.
 *
 * Hover pre-connect is meaningless on touch, so the warmup fires on
 * `pointerdown`: roughly a tap's worth of head start on the handshake.
 *
 * Every reachable venue is ASKED whether it carries the pair, the moment the
 * sheet opens (`useVenueListings`, shared with the desktop). One that answers
 * "no such market" says so and cannot be pressed: this sheet is the recovery
 * from a pair that would not load, and fourteen equally plausible tiles just
 * charge another handshake for the same wall. One that could not be asked
 * keeps no mark and stays open: a refusal means the venue said no, never that
 * nobody answered.
 */
import { memo, useCallback } from 'react'
import { Check, ChevronRight, Loader2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { useMobileActions, useMobileFocus } from '../mobile-focus-context'
import {
  useTradesOnPaper,
  useVenueTradePermission,
} from '../lib/venue-permission'
import { IconButton, SCREEN_TITLE } from '../primitives/phone-kit'
import { PickerSheet, usePickerMotion } from '../primitives/picker-sheet'
import { PRESS } from '../primitives/press'
import { flyToChip } from './search/fly-to-chip'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { CSSProperties, ReactNode } from 'react'
import type { MobileOverlay } from '../mobile-focus-context'
import type { MarketOption } from '@/hooks/use-available-markets'
import type { VenueListingStatus } from '@/hooks/use-venue-listings'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useVenueListings } from '@/hooks/use-venue-listings'
import { track } from '@/lib/analytics-events'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { useInstrumentName } from '@/lib/assistant-core/use-looking-at'
import { useChartConfig } from '@/lib/chart-terminal-context'
import { fitTitle } from '@/lib/fit-title'
import { haptic } from '@/lib/haptics'
import { useMarketData } from '@/lib/market-data-provider'
import { crossClassVenuesFor, venuesForClass } from '@/lib/market-ref/resolve'
import { perpTicker } from '@/lib/pairs'

/** Stable identity for the no-block case, so the probe effect stays quiet. */
const EMPTY_VENUES: Array<MarketOption> = []

type VenuePickerScreenProps = {
  overlay: Extract<MobileOverlay, { kind: 'venuePicker' }>
  onClose: () => void
}

export default memo(function VenuePickerScreen({
  overlay,
  onClose,
}: VenuePickerScreenProps) {
  const { t } = useTranslation()
  const { focusedPair, focusedInstrument, focusedClass, focusedVenue } =
    useMobileFocus()
  const { pushOverlay, setFocusedPair, setFocusedVenue } = useMobileActions()
  const { markets } = useAvailableMarkets()
  const { warmupMarket } = useMarketData()
  const { timeframe } = useChartConfig()
  const { name: pairName } = useInstrumentName(focusedPair, focusedVenue)
  const motion = usePickerMotion(onClose, overlay)
  const { close, handOver, isClosing } = motion

  const compatible = venuesForClass(focusedClass, focusedVenue, markets)
  const available = compatible.filter((m) => !m.desktopOnly)
  const desktopOnly = compatible.filter((m) => m.desktopOnly)

  // Only the tiles a tap can actually reach are asked: a desktop-only venue
  // would answer about the browser wall, which its own block already says.
  const listings = useVenueListings(focusedPair, available)

  // The same asset under another class, when there is one. Venues that need
  // the desktop are dropped here: the block is already the answer to a
  // question nobody asked, and a tile it cannot open does not earn the space.
  const other = crossClassVenuesFor(
    { cls: focusedClass, id: focusedInstrument },
    markets,
  )
  const otherOptions = (other?.options ?? EMPTY_VENUES).filter(
    (m) => !m.desktopOnly,
  )
  // Asked under the OTHER class's key, which is the pair those venues would
  // actually be handed.
  const otherListings = useVenueListings(
    otherOptions.length > 0 && other ? other.id : '',
    otherOptions.length > 0 ? otherOptions : EMPTY_VENUES,
  )

  const pick = useCallback(
    (market: string, from: HTMLElement) => {
      // A tile pressed while the sheet is already leaving is not a choice.
      if (isClosing()) return
      haptic('selection')
      if (market !== focusedVenue) {
        flyToChip(from, fillOf(focusedClass), 'venue')
        setFocusedVenue(market)
      }
      // The chart behind the sheet is reconnecting by the time it is gone.
      close('down')
    },
    [isClosing, focusedClass, focusedVenue, setFocusedVenue, close],
  )

  /** The pair and the venue move in one commit: never one against the other. */
  const pickOther = useCallback(
    (
      market: string,
      cls: InstrumentClass,
      id: string,
      from: HTMLElement,
    ): void => {
      if (isClosing()) return
      haptic('selection')
      track('venue_class_switched', {
        venue: market,
        asset_class: cls,
        outcome: 'moved',
        source: 'mobile-picker',
      })
      flyToChip(from, fillOf(cls), 'venue')
      setFocusedPair(id, cls)
      setFocusedVenue(market)
      close('down')
    },
    [isClosing, setFocusedPair, setFocusedVenue, close],
  )

  /** The page about the desktop app grows out of what was pressed. */
  const seeWhy = (from: HTMLElement) => {
    if (isClosing()) return
    haptic('selection')
    handOver(from)
    pushOverlay({ kind: 'settings', section: 'desktop' }, overlay)
  }

  const title = t('mobile.shell.overlays.venuePicker')

  return (
    <PickerSheet
      className="z-[45]"
      label={title}
      motion={motion}
      style={{ top: 'var(--pl-chart-top)', bottom: 0 }}
    >
      <header className="flex shrink-0 items-center px-4 pt-5">
        <h1 className={cn(SCREEN_TITLE, 'min-w-0 flex-1')}>{title}</h1>
        <IconButton
          icon={X}
          label={t('common.close')}
          onClick={() => close()}
        />
      </header>

      <div className="pl-pane-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(var(--pl-tabbar-total)+16px)]">
        <Block end={pairName} title={t('mobile.pickers.availableVenues')}>
          {available.map((venue) => (
            <VenueTile
              fill={assetClassVisual(focusedClass).fill}
              key={venue.value}
              listing={listings[venue.value] ?? 'checking'}
              onPick={pick}
              onWarmup={(market) =>
                warmupMarket(market, focusedPair, timeframe)
              }
              pair={pairName}
              selected={venue.value === focusedVenue}
              venue={venue}
            />
          ))}
        </Block>

        {other && otherOptions.length > 0 ? (
          <Block
            end={perpTicker(other.id)}
            title={t('mobile.pickers.asClass', {
              cls: t(assetClassVisual(other.cls).nameKey),
            })}
            tone={assetClassVisual(other.cls).text}
          >
            {otherOptions.map((venue) => (
              <VenueTile
                fill={assetClassVisual(other.cls).fill}
                key={venue.value}
                listing={otherListings[venue.value] ?? 'checking'}
                onPick={(market, from) =>
                  pickOther(market, other.cls, other.id, from)
                }
                // The other class's key: warming BTC-USDT against a futures
                // venue seeds nothing.
                onWarmup={(market) => warmupMarket(market, other.id, timeframe)}
                pair={other.id}
                selected={false}
                venue={venue}
              />
            ))}
          </Block>
        ) : null}

        {desktopOnly.length > 0 ? (
          <Block
            end={
              <button
                className="pl-press-text pl-hit-44 flex items-center gap-1"
                onClick={(event) => seeWhy(event.currentTarget)}
                type="button"
                {...PRESS}
              >
                {t('mobile.pickers.seeWhy')}
                <ChevronRight aria-hidden className="size-[15px]" />
              </button>
            }
            title={t('mobile.pickers.desktopOnlyVenues')}
          >
            {desktopOnly.map((venue) => (
              <button
                className={cn(TILE, 'min-h-[92px] text-muted-foreground')}
                key={venue.value}
                onClick={(event) => seeWhy(event.currentTarget)}
                type="button"
                {...PRESS}
              >
                <VenueLogo className="size-[30px] opacity-75" venue={venue} />
                <VenueName>{venue.label}</VenueName>
                <span className="sr-only">
                  {t('mobile.pickers.desktopOnlyVenue')}
                </span>
              </button>
            ))}
          </Block>
        ) : null}
      </div>
    </PickerSheet>
  )
})

const fillOf = (cls: InstrumentClass) => `var(--${assetClassVisual(cls).hue})`

const TILE =
  'pl-press relative flex min-w-0 flex-col justify-end rounded-[15px] bg-well px-[11px] pt-[11px] pb-2.5 text-left'

function Block({
  title,
  end,
  tone,
  children,
}: {
  title: string
  end: ReactNode
  /** The class colour, when it is not the class on the chart. */
  tone?: string
  children: ReactNode
}) {
  return (
    <section>
      <div className="flex items-center justify-between gap-3 pt-[18px] pb-[9px]">
        <h2
          className={cn(
            'shrink-0 font-display text-[21px] leading-none font-semibold tracking-[-0.04em]',
            tone,
          )}
        >
          {title}
        </h2>
        <span className="min-w-0 truncate text-[13px] text-muted-foreground">
          {end}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-[7px]">{children}</div>
    </section>
  )
}

function VenueLogo({
  venue,
  className,
}: {
  venue: MarketOption
  className?: string
}) {
  return (
    <span
      className={cn(
        'mb-auto flex size-[34px] shrink-0 items-center justify-center overflow-hidden rounded-pick',
        !venue.iconUrl && 'bg-key font-display text-sm font-semibold',
        className,
      )}
      data-glide-face
    >
      {venue.iconUrl ? (
        <img alt="" className="size-full object-cover" src={venue.iconUrl} />
      ) : (
        venue.label.slice(0, 1)
      )}
    </span>
  )
}

/** Four tiles in 375px leave a name about this much. */
const NAME_BOX = { size: 15.5, width: 60, height: 35, leading: 1.1 }

function VenueName({ children }: { children: string }) {
  return (
    <b
      className="mt-2 font-display leading-[1.1] font-semibold tracking-[-0.035em]"
      style={{ fontSize: fitTitle(children, NAME_BOX) } satisfies CSSProperties}
    >
      {children}
    </b>
  )
}

const VenueTile = memo(function VenueTile({
  venue,
  pair,
  selected,
  fill,
  listing,
  onPick,
  onWarmup,
}: {
  venue: MarketOption
  /** What the venue was asked about, for whoever cannot see the mark. */
  pair: string
  selected: boolean
  fill: string
  /** Its live answer to "do you carry this pair?" */
  listing: VenueListingStatus
  onPick: (market: string, from: HTMLElement) => void
  onWarmup: (market: string) => void
}) {
  const { t } = useTranslation()
  const permission = useVenueTradePermission(venue.value)
  const paper = useTradesOnPaper(venue.value)
  const refused = listing === 'unlisted' || listing === 'blocked'
  // "You are here" outranks "it has the pair": the venue you stand on may well
  // be the one that does not, and that is why the sheet is open.
  const closed = refused && !selected

  return (
    <button
      aria-pressed={selected}
      className={cn(
        TILE,
        'min-h-[104px]',
        selected && fill,
        closed && 'text-muted-foreground',
      )}
      disabled={closed}
      onClick={(event) => onPick(venue.value, event.currentTarget)}
      type="button"
      {...PRESS}
      onPointerDown={(event) => {
        PRESS.onPointerDown(event)
        if (!refused) onWarmup(venue.value)
      }}
    >
      <VenueLogo className={closed ? 'opacity-45' : undefined} venue={venue} />
      <VenueName>{venue.label}</VenueName>
      <span
        className={cn(
          'mt-[3px] text-[12.5px] leading-tight first-letter:uppercase',
          !selected && 'text-muted-foreground',
        )}
      >
        {t(
          listing === 'unlisted'
            ? 'mobile.pickers.notListedHere'
            : listing === 'blocked'
              ? 'mobile.pickers.notInRegion'
              : permission !== 'trade'
                ? 'mobile.shell.readOnly'
                : paper
                  ? 'accounts.paper'
                  : 'mobile.panels.trading',
        )}
      </span>
      <ListingMark pair={pair} status={listing} venue={venue.label} />
    </button>
  )
})

/** Only an answer gets a mark; the refusals are written on the tile. */
function ListingMark({
  status,
  pair,
  venue,
}: {
  status: VenueListingStatus
  pair: string
  venue: string
}) {
  const { t } = useTranslation()
  if (status !== 'checking' && status !== 'listed') return null
  const Icon = status === 'checking' ? Loader2 : Check
  return (
    <span className="absolute top-3 right-2.5">
      <span className="sr-only">
        {t(
          status === 'checking'
            ? 'layout.venueCheck.checking'
            : 'layout.venueCheck.listed',
          { pair, venue },
        )}
      </span>
      <Icon
        aria-hidden
        className={cn(
          'size-4 opacity-55',
          status === 'checking' && 'animate-spin',
        )}
        strokeWidth={2.25}
      />
    </span>
  )
}
