// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the four perps-discovery panes share.
 *
 * The funding matrix, the basis monitor, the OI leaders and the extremes rail
 * all answer the same question from the same snapshot, and the board puts them
 * on screen together. One hook, so four panes share one set of cache entries
 * and the row assembly runs once per data change instead of four times per
 * render; the panes differ in what they project out of it.
 *
 * The fan-out underneath is one query PER VENUE (see `useFundingRates`), which
 * is what lets every pane here render progressively: `columns` carries the
 * venues still out alongside the ones that answered, and `isPending` /
 * `isSettling` separate "nothing yet" from "filling in". A pane that treats
 * either as an empty state will flash it on every load.
 *
 * The pieces below are the other half of that: the countdown, the rate
 * formatting and the tint scale are read the same way in three panes, and a
 * second copy of the tint would have drifted the moment one pane changed what
 * "hot" means.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { RotateCw } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import { marketRefToPath } from '@pairlens/shared/market-ref'
import type { TopCoin } from '@pairlens/shared/instrument-types'

import type {
  FundingVenueResult,
  FuturesVenue,
} from '@/hooks/use-funding-rates'
import type { FundingRow } from '@/lib/futures/funding-rows'
import {
  fundingHistoryKey,
  useFundingRates,
  useFuturesFundingVenues,
  useOpenInterest,
} from '@/hooks/use-funding-rates'
import {
  useTopCoinsSnapshot,
  useTopCoinsSnapshotState,
} from '@/hooks/use-top-coins-snapshot'
import { formatCountdown as formatDuration } from '@/components/equities/session-pieces'
import { PaneErrorBanner } from '@/components/panes/pane-primitives'
import { PaneNotice, PaneNoticeButton } from '@/components/panes/pane-notice'
import { openInterestValue } from '@/lib/futures/funding-math'
import { buildFundingRows } from '@/lib/futures/funding-rows'
import { isMachineText } from '@/lib/messages/machine-text'

/**
 * Assets named to the venues that cannot sweep.
 *
 * Twenty-five is the whole visible board plus headroom: the matrix shows a
 * dozen rows and the OI list five, and every extra asset is one more REST call
 * on a per-symbol venue.
 */
const BASE_HINT_COUNT = 25

export type FundingScanner = {
  venues: Array<FuturesVenue>
  results: Array<FundingVenueResult>
  rows: Array<FundingRow>
  topCoins: Map<string, TopCoin>
  /**
   * The venues a board should draw a column for: the ones that answered, plus
   * the ones still sweeping. Ordering is the venue order, so a column never
   * moves sideways as its neighbours land.
   */
  columns: Array<FundingVenueResult>
  /** Nothing has landed yet — the panes draw their skeleton. */
  isPending: boolean
  /** Some venues answered and others are still out. */
  isSettling: boolean
  /**
   * Venues this build cannot reach at all, kept apart from the ones that
   * broke.
   *
   * Two thirds of the perp fleet serve REST without CORS headers, so in a
   * browser they are simply absent — a fact about where the terminal is
   * running, not about the venue. Rendering that as an error banner per venue
   * put two amber blocks above a working matrix on every browser session, and
   * amber above data reads as "this is wrong".
   */
  desktopOnly: Array<FundingVenueResult>
  /** Venues that genuinely failed, for the per-venue banners. */
  errors: Array<FundingVenueResult>
}

export function useFundingScanner(): FundingScanner {
  const venues = useFuturesFundingVenues()
  const topCoins = useTopCoinsSnapshot()
  const topCoinsState = useTopCoinsSnapshotState()

  const bases = useMemo(
    () =>
      [...topCoins.values()]
        .sort((a, b) => a.rank - b.rank)
        .slice(0, BASE_HINT_COUNT)
        .map((coin) => coin.symbol.toUpperCase()),
    [topCoins],
  )

  const {
    data: results,
    isPending,
    isSettling,
  } = useFundingRates(venues, {
    bases,
    // The hint set is part of the cache key, so sweeping before the ranking
    // lands would cost every venue a second round trip and repaint a filled
    // matrix back to skeletons. A ranking that never arrives is not a reason
    // to wait forever: the venues that can sweep their whole universe do it
    // without a hint.
    enabled: topCoinsState !== 'loading',
  })

  const rows = useMemo(() => {
    const rankOf = (base: string) =>
      topCoins.get(base)?.rank ?? Number.POSITIVE_INFINITY
    return buildFundingRows(results, rankOf)
  }, [results, topCoins])

  const desktopOnly = useMemo(
    () => results.filter((r) => r.desktopOnly),
    [results],
  )
  const errors = useMemo(
    () => results.filter((r) => !r.desktopOnly && r.error !== null),
    [results],
  )
  const columns = useMemo(() => boardVenues(results), [results])

  return {
    venues,
    results,
    rows,
    topCoins,
    columns,
    isPending,
    isSettling,
    desktopOnly,
    errors,
  }
}

/** A contract to ask about, with the mark that prices its open contracts. */
export type InterestTarget = { market: string; pair: string; mark?: number }

export type InterestReading = { value: number; change24h: number | null }

/**
 * Open interest in dollars for a named set of contracts, keyed by venue and
 * contract (`fundingHistoryKey`).
 *
 * By venue as well as by pair: two venues both list BTC-USDT-USDT and their
 * marks differ, so a lookup by pair alone would price one venue's contracts at
 * the other one's mark.
 *
 * With `history` the figures come first and the 24h change after them. The
 * change is a request of its own per contract, and a list that waited for the
 * last of those held back numbers it already had.
 */
export function useInterestReadings(
  venues: Array<FuturesVenue>,
  targets: Array<InterestTarget>,
  history: boolean,
): {
  readings: Map<string, InterestReading>
  /** Venues that were asked and publish no open interest at all. */
  silent: Array<{ market: string; label: string }>
  isPending: boolean
  /** The figures are in and the change over the day is still on its way. */
  isChangePending: boolean
} {
  const pairsByMarket = useMemo(() => {
    const map: Record<string, Array<string>> = {}
    for (const target of targets) {
      ;(map[target.market] ??= []).push(target.pair)
    }
    return map
  }, [targets])

  const figures = useOpenInterest(venues, pairsByMarket)
  const changes = useOpenInterest(venues, pairsByMarket, history)
  // The second answer holds the first one too.
  const data = changes.data ?? figures.data
  const isPending = data === undefined
  const isChangePending = history && !isPending && changes.isPending

  return useMemo(() => {
    const marks = new Map<string, number>()
    for (const { market, pair, mark } of targets) {
      if (mark !== undefined) marks.set(fundingHistoryKey(market, pair), mark)
    }
    const readings = new Map<string, InterestReading>()
    for (const result of data ?? []) {
      for (const entry of result.entries) {
        const key = fundingHistoryKey(result.market, entry.pair)
        const mark = marks.get(key)
        const value = openInterestValue({
          ...(entry.value !== undefined ? { value: entry.value } : {}),
          ...(entry.amount !== undefined ? { amount: entry.amount } : {}),
          ...(entry.contractSize !== undefined
            ? { contractSize: entry.contractSize }
            : {}),
          ...(mark !== undefined ? { markPrice: mark } : {}),
        })
        if (value === null) continue
        readings.set(key, { value, change24h: entry.change24h ?? null })
      }
    }
    return {
      readings,
      silent: (data ?? []).filter(
        (result) =>
          !result.supported && (pairsByMarket[result.market]?.length ?? 0) > 0,
      ),
      isPending: targets.length > 0 && isPending,
      isChangePending,
    }
  }, [data, isPending, isChangePending, pairsByMarket, targets])
}

/**
 * A venue's name on a board that is only about perpetuals.
 *
 * "Binance Futures" says the class a second time and is what gets cut off in a
 * column header. Where a sentence has to tell it from the spot venue (the line
 * about the desktop app), the full name stays.
 */
export function perpVenueName(label: string): string {
  return label.replace(/\s+Futures$/i, '')
}

/** Venues that answered with at least one contract, in a stable order. */
export function answeringVenues(
  results: Array<FundingVenueResult>,
): Array<FundingVenueResult> {
  return results.filter((r) => r.entries.length > 0)
}

/**
 * Venues worth a column: answered, or still answering.
 *
 * A pending venue earns its header on the board's first paint. The reader sees
 * WHICH exchanges are being asked while they are being asked, which is the
 * difference between a board that is loading and a board that looks broken;
 * the column drops out only if the venue comes back with nothing.
 */
export function boardVenues(
  results: Array<FundingVenueResult>,
): Array<FundingVenueResult> {
  return results.filter((r) => r.entries.length > 0 || r.pending)
}

// ── Pieces ────────────────────────────────────────────────────────────

/**
 * Time to the next settlement, ticking once a second.
 *
 * Its own component on purpose: it is the one thing on these boards that
 * re-renders every second, and inlining it would re-render a table of a hundred
 * cells at the same cadence.
 */
export function FundingCountdown({ toMs }: { toMs: number | null }) {
  const { t } = useTranslation()
  const left = useTimeLeft(toMs)

  if (left === null) return <span>{t('funding.stampUnknown')}</span>
  return <span className="font-mono tabular-nums">{formatCountdown(left)}</span>
}

/** The same clock in words, "4h 56m", for where it is the big number. */
export function FundingTimeLeft({ toMs }: { toMs: number | null }) {
  const { t } = useTranslation()
  const left = useTimeLeft(toMs)
  return left === null ? t('funding.stampUnknown') : formatDuration(t, left)
}

function useTimeLeft(toMs: number | null): number | null {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (toMs === null) return
    const id = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(id)
  }, [toMs])

  return toMs === null ? null : Math.max(toMs - now, 0)
}

/** `HH:MM:SS`, floored, never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(Math.floor(ms / 1000), 0)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return [hours, minutes, seconds]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

/** A fraction as a signed percentage: `0.109` → `+10.9%`. */
export function signedPercent(value: number, digits = 1): string {
  const pct = value * 100
  return `${pct > 0 ? '+' : ''}${pct.toFixed(digits)}%`
}

/** A fraction as a percentage with no forced sign: `0.000412` → `0.0412%`. */
export function ratePercent(value: number, digits = 4): string {
  return `${(value * 100).toFixed(digits)}%`
}

/**
 * The fill of a funding cell: orange when longs pay, neutral when shorts do.
 *
 * Not green and red. Those two mean money you made or lost everywhere in the
 * terminal, and a funding rate is neither: the same +11% is a cost to one side
 * and income to the other. Orange is the colour of perpetuals, so "longs pay"
 * takes it and the rarer case steps back to grey.
 *
 * 60% a year is the top of the scale, roughly where a crowded perp sits before
 * it unwinds, and the curve bends so that ordinary rates still differ from each
 * other instead of all sitting at the faint end.
 */
export function rateTint(annualized: number): string {
  const heat = Math.min(1, Math.pow(Math.abs(annualized) / 0.6, 0.8))
  return annualized >= 0
    ? `color-mix(in oklab, var(--field-orange) ${(8 + heat * 44).toFixed(0)}%, var(--card))`
    : `color-mix(in oklab, var(--foreground) ${(4 + heat * 30).toFixed(0)}%, var(--card))`
}

/** The same two sides as text: perp orange while longs pay, ink while not. */
export function rateText(annualized: number): string {
  return annualized >= 0 ? 'text-asset-perp-text' : 'text-foreground'
}

/**
 * The placeholder a data cell shows for a figure nobody published.
 *
 * A glyph rather than the words "n/a": a column of prose in a grid of numbers
 * is the loudest thing on the pane, and what it says is "nothing here". The
 * words survive as the accessible name, so a screen reader still gets a
 * sentence instead of a dash.
 */
export function NullGlyph({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <span
      aria-label={t('funding.na')}
      className={cn('text-muted-foreground', className)}
    >
      --
    </span>
  )
}

/**
 * Venue names as one readable list, in the reader's own language.
 *
 * `Intl.ListFormat` is what knows that English wants "A and B" and Japanese
 * wants "A、B"; the comma fallback is for the handful of engines that ship
 * without it, where a slightly stiff list beats a thrown error above a working
 * pane.
 */
export function joinVenueNames(
  names: Array<string>,
  language: string,
  type: 'conjunction' | 'disjunction' = 'conjunction',
): string {
  if (typeof Intl.ListFormat === 'function') {
    try {
      return new Intl.ListFormat(language, {
        style: 'long',
        type,
      }).format(names)
    } catch {
      // An unsupported tag: fall through rather than lose the line.
    }
  }
  return names.join(', ')
}

/**
 * Every venue asked and none answered. Not the same as having nothing to show,
 * which is what a panel's own empty state says.
 */
export function VenuesSilent({
  venues,
}: {
  venues: Array<Pick<FundingVenueResult, 'label'>>
}) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  return (
    <PaneNotice
      title={t('search.tail.failed', {
        names: joinVenueNames(
          venues.map((venue) => venue.label),
          i18n.language,
        ),
      })}
    >
      <PaneNoticeButton
        onClick={() => {
          void queryClient.invalidateQueries({ queryKey: ['futures-funding'] })
          void queryClient.invalidateQueries({
            queryKey: ['futures-open-interest'],
          })
        }}
      >
        <RotateCw strokeWidth={2} />
        {t('search.tail.retry')}
      </PaneNoticeButton>
    </PaneNotice>
  )
}

/** One line for every venue that failed the same way, not one line each. */
export function VenueErrors({
  errors,
}: {
  errors: Array<Pick<FundingVenueResult, 'label' | 'error'>>
}) {
  const { i18n } = useTranslation()
  if (errors.length === 0) return null

  const groups = new Map<string, { venues: Array<string>; raw: string }>()
  for (const { label, error } of errors) {
    const message = error ?? ''
    const key = isMachineText(message) ? '' : message
    const group = groups.get(key)
    groups.set(key, {
      venues: [...(group?.venues ?? []), label],
      raw: group ? `${group.raw}\n${message}` : message,
    })
  }

  return (
    <div className="mb-2 flex shrink-0 flex-col gap-1.5">
      {[...groups].map(([key, { venues, raw }]) => (
        <PaneErrorBanner
          key={key}
          message={key || raw}
          venue={joinVenueNames(venues, i18n.language)}
        />
      ))}
    </div>
  )
}

/**
 * The token mark a scanner row leads with: real logo, or a lettered disc.
 *
 * The disc is also the FALLBACK, not just the placeholder. A logo host that
 * 404s hands the browser its own broken-image glyph, which is the one graphic
 * on the pane that says nothing and looks like a bug; catching `error` turns
 * that into the same lettered disc a coin with no artwork gets.
 */
export function AssetMark({
  base,
  logoUrl,
  className,
}: {
  base: string
  logoUrl?: string | null
  className?: string
}) {
  const [failed, setFailed] = useState(false)

  if (logoUrl && !failed) {
    return (
      <img
        alt=""
        className={cn('size-5 shrink-0 rounded-full', className)}
        loading="lazy"
        onError={() => setFailed(true)}
        src={logoUrl}
      />
    )
  }
  return (
    <span
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded-full bg-raised font-display text-[10px] font-bold',
        className,
      )}
    >
      {base.slice(0, 1)}
    </span>
  )
}

/** Open the contract behind a scanner cell on its own venue's tape. */
export function useOpenContract(): (market: string, pair: string) => void {
  const navigate = useNavigate()
  const ref = useRef(navigate)
  ref.current = navigate
  return useMemo(
    () => (market: string, pair: string) => {
      void ref.current({
        to: marketRefToPath({ cls: 'perp', market, id: pair }),
      })
    },
    [],
  )
}
