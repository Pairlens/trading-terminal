// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Whether the prices on this board can be believed, said as quietly as that
 * can be said: a signal beside the exchange it belongs to, in the grey of the
 * other small print, with the round trip next to it.
 *
 * It speaks up only when something is wrong. Then the number gives way to a
 * word in the warning colour, which grows away from the exchange button, so
 * nothing else in the row moves. Everything there is to know is in the card
 * behind it. It is never green: on a board green is money.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'

import { MarketIcon, useVenueFace } from './market-picker'
import type { ReactNode } from 'react'
import type { ConnectionState, RoundTrip } from '@/lib/connection-state'
import type { InstrumentDesk } from '@/lib/instrument-desk-context'

import { track } from '@/lib/analytics-events'
import {
  SIGNAL_BARS,
  connectionState,
  isSlow,
  isTrouble,
  litBars,
  roundTripParts,
  shownRoundTrip,
} from '@/lib/connection-state'
import { countryName } from '@/lib/countries'
import { formatSecondsAgo } from '@/lib/format-time'
import { useMarketData } from '@/lib/market-data-provider'
import { useCountrySetting } from '@/lib/region-settings'
import { streamHealth } from '@/lib/stream-health'
import { useStreamHealth } from '@/hooks/use-stream-health'
import { useVenueLatency } from '@/hooks/use-venue-latency'
import { usePairUnavailable } from '@/stores/pair-availability-store'
import './connection-indicator.css'

/** Static keys: the i18n audit cannot follow a template literal. */
const LABEL_KEY: Record<ConnectionState, string> = {
  live: 'connection.live',
  connecting: 'connection.connecting',
  delayed: 'connection.delayed',
  stalled: 'connection.stalled',
  nodata: 'connection.noData',
  offline: 'connection.offline',
}

const DETAIL_KEY: Record<ConnectionState, string> = {
  live: 'connection.tooltipLive',
  connecting: 'connection.tooltipConnecting',
  delayed: 'connection.tooltipDelayed',
  stalled: 'connection.tooltipStalled',
  nodata: 'connection.tooltipNoData',
  offline: 'connection.tooltipOffline',
}

/**
 * One report per venue per minute. A link that flaps produces the same finding
 * on the tenth transition as on the first, and the event exists to calibrate a
 * threshold rather than to count someone's train journey.
 */
const DELAY_REPORT_COOLDOWN_MS = 60_000
const lastDelayReportAt = new Map<string, number>()

/**
 * In a narrow chart the price needs the room, until the controls get a row of
 * their own (below 520px). A word of trouble always stays.
 */
const ROOM_FOR_TEXT = '@min-[520px]/price:@max-[600px]/price:hidden'

/**
 * Changing pair leaves a moment in which nothing has arrived. Saying so then
 * would only be a flicker, so silence has to last before it is mentioned. On a
 * fresh board it is mentioned at once: nothing was live before it.
 */
const WAITING_AFTER_MS = 1_000

function useWaitingForPrices(idle: boolean): boolean {
  const [waiting, setWaiting] = useState(idle)
  useEffect(() => {
    if (!idle) {
      setWaiting(false)
      return
    }
    const timer = setTimeout(
      // A board that asked for no prices is not waiting for any.
      () => setWaiting(streamHealth.hasStreams()),
      WAITING_AFTER_MS,
    )
    return () => clearTimeout(timer)
  }, [idle])
  return idle && waiting
}

export function ConnectionIndicator({
  desk,
  className,
}: {
  desk: InstrumentDesk
  className?: string
}) {
  const { t } = useTranslation()
  const { market, streamPairKey } = desk
  const { status, pluginsReady } = useMarketData()
  const health = useStreamHealth()
  const waiting = useWaitingForPrices(health === 'idle')
  const unavailable = usePairUnavailable(market, streamPairKey)
  const latency = useVenueLatency(market)

  const state = connectionState({
    status,
    pluginsReady,
    health,
    waiting,
    unavailable,
  })
  const trip = useMemo(() => shownRoundTrip(latency), [latency])

  // Whether the thresholds behind the warning are calibrated is not knowable
  // from here: they were derived from what a healthy feed looks like, and both
  // ways of being wrong are silent. See `market_data_delayed`.
  useEffect(() => {
    if (state !== 'delayed' || !market) return
    const now = Date.now()
    if (now - (lastDelayReportAt.get(market) ?? 0) < DELAY_REPORT_COOLDOWN_MS) {
      return
    }
    lastDelayReportAt.set(market, now)
    track('market_data_delayed', { venue: market })
  }, [state, market])

  const label = t(LABEL_KEY[state])
  const number =
    state === 'live' && trip ? roundTripParts(trip.ms, trip.estimated) : null
  const warns = isTrouble(state) || (state === 'live' && isSlow(trip))

  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        aria-label={
          number
            ? `${label}, ${t('connection.latencyAria', { value: `${number.figure} ${number.unit}` })}`
            : label
        }
        className={cn(
          'inline-flex h-8 min-w-0 shrink-0 items-center gap-[7px] rounded-chip border-0 bg-transparent px-2 text-xs font-medium whitespace-nowrap outline-hidden transition-colors hover:bg-card focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-card',
          // On a row of its own it starts on the edge of what is above it.
          '@max-[520px]/price:-ml-2',
          warns ? 'text-caution' : 'text-muted-foreground',
          className,
        )}
      >
        {trip && state === 'live' ? (
          <Figure
            ms={trip.ms}
            estimated={trip.estimated}
            className={ROOM_FOR_TEXT}
          />
        ) : (
          <span
            className={cn(
              'max-w-40 truncate',
              state === 'live' && ROOM_FOR_TEXT,
            )}
          >
            {label}
          </span>
        )}
        <Signal state={state} trip={trip} />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[272px] gap-0 p-3.5 text-[13px]">
        <ConnectionCard desk={desk} state={state} label={label} trip={trip} />
      </PopoverContent>
    </Popover>
  )
}

/** A space as wide as a digit would tear the unit off its number. */
function Figure({
  ms,
  estimated,
  className,
}: {
  ms: number
  estimated?: boolean
  className?: string
}) {
  const { figure, unit } = roundTripParts(ms, estimated)
  return (
    <span className={cn('text-xs', className)}>
      <span className="font-mono tabular-nums">{figure}</span>
      <span className="ml-[3px]">{unit}</span>
    </span>
  )
}

/** The bars: 3px wide, 1px apart, on whole pixels so none of them blurs. */
function Signal({
  state,
  trip,
}: {
  state: ConnectionState
  trip: RoundTrip | null
}) {
  const lit = litBars(state, trip)
  const looking = state === 'connecting' || state === 'stalled'
  return (
    <svg
      aria-hidden
      width={15}
      height={12}
      viewBox="0 0 15 12"
      fill="currentColor"
      className="signal shrink-0 -translate-y-px"
      data-looking={looking || undefined}
    >
      {Array.from({ length: SIGNAL_BARS }, (_, i) => (
        <rect
          key={i}
          className="signal-bar"
          data-lit={i < lit || undefined}
          style={{ '--bar': i } as React.CSSProperties}
          x={i * 4}
          y={9 - i * 3}
          width={3}
          height={3 + i * 3}
          rx={1}
        />
      ))}
    </svg>
  )
}

function ConnectionCard({
  desk,
  state,
  label,
  trip,
}: {
  desk: InstrumentDesk
  state: ConnectionState
  label: string
  trip: RoundTrip | null
}) {
  const { t, i18n } = useTranslation()
  const venue = useVenueFace(desk.market, desk.marketOptions, desk.assetClass)
  const country = useCountrySetting()

  return (
    <>
      <div className="flex items-center gap-2">
        <MarketIcon option={venue} />
        <PopoverTitle className="min-w-0 flex-1 truncate font-display text-[15px] font-semibold tracking-[-0.02em]">
          {venue.label}
        </PopoverTitle>
        <span
          className={cn(
            'font-medium',
            isTrouble(state) ? 'text-caution' : 'text-muted-foreground',
          )}
        >
          {label}
        </span>
      </div>
      <PopoverDescription className="mt-1.5 leading-[1.4]">
        {t(DETAIL_KEY[state])}
      </PopoverDescription>
      <dl className="mt-3 flex flex-col gap-1.5">
        <LastUpdate />
        {trip && (
          <Fact label={t('connection.roundTrip')} caution={isSlow(trip)}>
            <Figure ms={trip.ms} estimated={trip.estimated} />
          </Fact>
        )}
        {trip && !trip.estimated && (
          <Fact label={t('connection.fastest')}>
            <Figure ms={trip.fastestMs} />
          </Fact>
        )}
        {/* It decides which of an exchange's addresses answers. */}
        {country && (
          <Fact label={t('connection.country')}>
            {countryName(country, i18n.language)}
          </Fact>
        )}
      </dl>
      {trip?.estimated && (
        <p className="mt-2.5 text-xs leading-[1.4] text-muted-foreground">
          {t('connection.latencyEstimateDetail')}
        </p>
      )}
    </>
  )
}

/** Counts while the card is open, and only then. Nothing else needs it. */
function LastUpdate() {
  const { t, i18n } = useTranslation()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [])

  const at = streamHealth.getLastDeliveryAt()
  if (at === 0) return null
  return (
    <Fact label={t('connection.lastUpdate')}>
      {formatSecondsAgo(now - at, i18n.language)}
    </Fact>
  )
}

function Fact({
  label,
  caution = false,
  children,
}: {
  label: string
  caution?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('text-right font-medium', caution && 'text-caution')}>
        {children}
      </dd>
    </div>
  )
}
