// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What is coming: who reports, and what is about to list.
 *
 * Everything is grouped by day rather than sorted into a flat table, because
 * the only reading anyone wants from a calendar is "which day". With width the
 * days stand side by side like a week on a wall; without it, or when there is
 * only one day to show, they stack and every row says more about itself.
 *
 * Inside a day the rows split again, into before the bell, after the close and
 * the ones nobody stated a slot for. Two sources fill that: the provider's
 * calendar states a time of day for reports inside about thirty days, and
 * beyond that the App Server reads the company's own habit off its past Item
 * 2.02 filings. Neither is a guess, and the third bucket is never folded into
 * the more plausible of the other two, because the slot is the one detail a
 * trader positions on.
 *
 * What a row does NOT carry is the half of the picture that no free source
 * sells: there is no revenue estimate, no reported EPS, no beat or miss, and no
 * options-implied move. Each of those is a licensed product, and a calendar
 * that printed a plausible one would be read as fact.
 *
 * Three windows on earnings, because the whole market reports about four
 * hundred times a week and nobody reads that: today, the week, and the one that
 * is actually useful, the next report for each name already on a watchlist.
 * Today is the default, and that also means the board's movers and this pane
 * ask for the same one-day window and share a single request. Listings are the
 * fourth choice: the entire forward pipeline is a few dozen rows. Past a cap a
 * day stops drawing rows and says how many it left out rather than mounting a
 * thousand of them (each row also resolves a logo).
 *
 * Rows link at the chart through `chartLinkProps`, so a name in the calendar is
 * one click from its tape. Listings do not: there is no tape to link to until
 * the thing lists.
 */
import { useState } from 'react'
import { CalendarDays, Rocket } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'

import { cn } from '@pairlens/ui'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@pairlens/ui/components/ui/tabs'
import type {
  EarningsCalendarEntry,
  IpoCalendarEntry,
} from '@pairlens/shared/instrument-types'

import type { BulkQuote } from '@/hooks/use-bulk-ticker-quotes'
import type { FundamentalsUnavailable } from '@/lib/equities/unavailable'
import type {
  EarningsDayGroup,
  EarningsSlotGroup,
} from '@/lib/equities/earnings-schedule'
import { CalendarDay } from '@/components/equities/calendar-day'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { PANE_FOOTNOTE, PaneEmpty } from '@/components/panes/pane-primitives'
import {
  DEFAULT_EARNINGS_DAYS,
  useEarningsCalendar,
  useIpoCalendar,
} from '@/hooks/use-equity-fundamentals'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { useNewYorkDay } from '@/hooks/use-new-york-day'
import { useRoom } from '@/hooks/use-room'
import { useWatchedEquities } from '@/hooks/use-watched-equities'
import { chartLinkProps } from '@/lib/market-ref/link'
import { entryToMarketRef } from '@/lib/market-ref/entry'
import {
  capSlots,
  groupEarningsByDate,
  groupEarningsBySlot,
  groupIposByDate,
} from '@/lib/equities/earnings-schedule'
import { calendarDayKind } from '@/lib/equities/new-york-day'
import { formatMoneyPrecise } from '@/lib/equities/company-format'
import { formatIpoPriceRange } from '@/lib/equities/ipo-range'
import {
  calendarParts,
  formatCalendarDay,
} from '@/lib/equities/economic-schedule'
import { quarterLabel } from '@/lib/equities/quarter-label'

type ScopeId = 'today' | 'week' | 'watchlist'
type ViewId = ScopeId | 'ipo'

const VIEWS: ReadonlyArray<ViewId> = ['today', 'week', 'watchlist', 'ipo']

/** A quarter ahead for watched names: their next print, whenever it lands. */
const WATCHLIST_DAYS = 92

/** Enough rows to scan, few enough to mount. */
const MAX_ROWS = 80

/** The same idea for one of several days standing side by side. */
const MAX_PER_DAY = 24

export function EarningsCalendarPane() {
  const { t } = useTranslation()
  const [view, setView] = useState<ViewId>('today')
  const earnings = view !== 'ipo'

  return (
    <Tabs
      className="flex h-full min-h-0 flex-col gap-0"
      onValueChange={(value) => setView(value as ViewId)}
      value={view}
    >
      {earnings && (
        <PaneHeaderMetric>{t('earningsCalendar.epsHeader')}</PaneHeaderMetric>
      )}
      <TabsList
        aria-label={t('earningsCalendar.scopeLabel')}
        className="no-scrollbar max-w-full shrink-0 justify-start overflow-x-auto py-1"
        variant="line"
      >
        {VIEWS.map((id) => (
          <TabsTrigger className="flex-none" key={id} value={id}>
            {id === 'ipo'
              ? t('earningsCalendar.ipo.title')
              : t(`earningsCalendar.scopes.${id}`)}
          </TabsTrigger>
        ))}
      </TabsList>

      {/* Only the view on screen is mounted, so the others ask for nothing. */}
      <TabsContent className="min-h-0 flex-1" value={view}>
        {earnings ? <EarningsView scope={view} /> : <IpoView />}
      </TabsContent>
    </Tabs>
  )
}

function EarningsView({ scope }: { scope: ScopeId }) {
  const { t } = useTranslation()
  const watched = useWatchedEquities()
  // One read of the broker's bulk snapshot for the whole view. Every row wants
  // the day's move on its ticker, and a hook per row would re-derive the same
  // map eighty times.
  const quotes = useBulkTickerQuotes()
  const [room, wide] = useRoom({ width: 480, height: 150 })

  const isWatchlist = scope === 'watchlist'
  const { data, isLoading, unavailable } = useEarningsCalendar({
    days: isWatchlist
      ? WATCHLIST_DAYS
      : scope === 'today'
        ? DEFAULT_EARNINGS_DAYS
        : 7,
    symbols: isWatchlist ? watched : undefined,
    // Asking the whole market for a filter of nothing would return the whole
    // market, which is the opposite of what this scope means.
    enabled: !isWatchlist || watched.length > 0,
  })

  const entries = data?.entries ?? []
  const days = groupEarningsByDate(entries)

  if (unavailable) return <UnavailableState reason={unavailable} />
  if (isWatchlist && watched.length === 0) {
    return (
      <PaneEmpty
        body={t('earningsCalendar.noWatchedBody')}
        icon={CalendarDays}
        title={t('earningsCalendar.noWatchedTitle')}
      />
    )
  }
  if (isLoading) return <LoadingRows />
  if (days.length === 0) {
    return (
      <PaneEmpty
        body={t(`earningsCalendar.noneInWindowBody.${scope}`)}
        icon={CalendarDays}
        title={t('earningsCalendar.noneInWindowTitle')}
      />
    )
  }

  return (
    <div className="h-full min-h-0" ref={room}>
      {wide && days.length > 1 ? (
        <DayColumns days={days} quotes={quotes} />
      ) : (
        <DayList quotes={quotes} total={entries.length} days={days} />
      )}
    </div>
  )
}

// ── Side by side ────────────────────────────────────────────────────

/**
 * The next days as columns: five at a time, and the rest a scroll away.
 *
 * The rows sit at the foot of a column so the big numbers keep one line across
 * the top whatever each day holds.
 */
function DayColumns({
  days,
  quotes,
}: {
  days: Array<EarningsDayGroup>
  quotes: ReadonlyMap<string, BulkQuote>
}) {
  return (
    <div className="grid h-full auto-cols-[calc((100%-16px)/3)] grid-flow-col gap-2 overflow-x-auto overscroll-x-contain pt-1 [scrollbar-width:thin] @min-[38rem]/pane:auto-cols-[calc((100%-32px)/5)]">
      {days.map((day) => (
        <DayColumn day={day} key={day.date} quotes={quotes} />
      ))}
    </div>
  )
}

function DayColumn({
  day,
  quotes,
}: {
  day: EarningsDayGroup
  quotes: ReadonlyMap<string, BulkQuote>
}) {
  const { t, i18n } = useTranslation()
  const { day: number, month, weekday } = calendarParts(day.date, i18n.language)
  const name = useDayName(day.date)
  const { slots, left } = capSlots(
    groupEarningsBySlot(day.entries),
    MAX_PER_DAY,
  )

  return (
    <section className="flex min-h-0 min-w-0 flex-col rounded-xl bg-well p-3">
      <h3 className="shrink-0">
        <span className="block font-display text-[clamp(30px,6.5cqi,44px)] leading-[0.85] font-semibold tracking-[-0.055em]">
          {number}
        </span>
        <span className="mt-1.5 block truncate text-[12px] text-muted-foreground">
          {name ? (
            <span className="font-semibold text-foreground">{name}</span>
          ) : (
            `${month}, ${weekday}`
          )}
        </span>
      </h3>
      <div className="no-scrollbar -mx-1.5 mt-2 flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="mt-auto grid gap-1">
          {slots.map((group) => (
            <div key={group.slot}>
              <SlotName group={group} slots={slots.length} />
              {group.entries.map((entry) => (
                <EarningsCell
                  entry={entry}
                  key={entry.symbol}
                  quote={quotes.get(entry.symbol.toUpperCase())}
                />
              ))}
            </div>
          ))}
          {left > 0 && (
            <p className="px-1.5 pt-1 text-[12px] text-muted-foreground">
              {t('earningsCalendar.more', { count: left })}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

/** Logo, ticker, the street's number. The rest is one hover or click away. */
function EarningsCell({
  entry,
  quote,
}: {
  entry: EarningsCalendarEntry
  quote?: BulkQuote
}) {
  const link = useChartLink(entry.symbol)
  const about = useEntryAbout(entry)
  const move = quote && formatMove(quote.change24h)

  return (
    <Link
      {...link}
      className="grid min-h-11 grid-cols-[36px_minmax(0,1fr)] items-center gap-2.5 rounded-chip px-1.5 outline-hidden transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      title={[about, move].filter(Boolean).join(', ') || undefined}
    >
      <PairAvatar
        assetClass="stocks"
        base={entry.symbol}
        className="rounded-[9px]"
        size="md"
      />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[13.5px] font-semibold">
          {entry.symbol}
        </span>
        <span className="block truncate font-mono text-[12.5px] text-muted-foreground tabular-nums">
          <Estimate entry={entry} />
        </span>
      </span>
    </Link>
  )
}

// ── Stacked ─────────────────────────────────────────────────────────

function DayList({
  days,
  quotes,
  total,
}: {
  days: Array<EarningsDayGroup>
  quotes: ReadonlyMap<string, BulkQuote>
  total: number
}) {
  const { t } = useTranslation()
  let room = MAX_ROWS
  const shown = days.flatMap((day) => {
    if (room <= 0) return []
    const entries = day.entries.slice(0, room)
    room -= entries.length
    return [{ date: day.date, slots: groupEarningsBySlot(entries) }]
  })

  return (
    <div className="-mx-1.5 h-full overflow-y-auto px-1.5">
      {shown.map((day) => (
        <NamedDay date={day.date} key={day.date}>
          {day.slots.map((group) => (
            <div key={group.slot}>
              <SlotName
                className="px-0"
                group={group}
                slots={day.slots.length}
              />
              <div className="grid gap-x-6 @min-[46rem]/pane:grid-cols-2">
                {group.entries.map((entry) => (
                  <EarningsRow
                    entry={entry}
                    key={entry.symbol}
                    quote={quotes.get(entry.symbol.toUpperCase())}
                  />
                ))}
              </div>
            </div>
          ))}
        </NamedDay>
      ))}
      {total > MAX_ROWS && (
        <p className={cn('py-2', PANE_FOOTNOTE)}>
          {t('earningsCalendar.capped', { shown: MAX_ROWS, total })}
        </p>
      )}
    </div>
  )
}

/**
 * One scheduled report: who, which period, the street's number, and what the
 * tape has done today.
 *
 * The name and the period it is about belong together, 'NVIDIA, quarter to Jul
 * 2026' is one thought, so they share the second line.
 */
function EarningsRow({
  entry,
  quote,
}: {
  entry: EarningsCalendarEntry
  /** The day's move, when a broker is streaming this ticker. Blank otherwise. */
  quote?: BulkQuote
}) {
  const { t, i18n } = useTranslation()
  const link = useChartLink(entry.symbol)
  const about = useEntryAbout(entry)

  return (
    <Link
      {...link}
      className="-mx-1.5 flex min-h-11 items-center gap-2.5 rounded-chip px-1.5 outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <PairAvatar
        assetClass="stocks"
        base={entry.symbol}
        className="rounded-[8px]"
        size="sm"
      />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[13.5px] font-semibold">
          {entry.symbol}
        </span>
        {about && (
          <span
            className="block truncate text-[12px] text-muted-foreground"
            title={
              entry.fiscalDateEnding
                ? t('earningsCalendar.periodEnded', {
                    date: formatCalendarDay(
                      entry.fiscalDateEnding,
                      i18n.language,
                    ),
                  })
                : undefined
            }
          >
            {about}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right font-mono text-[12.5px] leading-tight tabular-nums">
        <span className="block font-semibold">
          <Estimate entry={entry} />
        </span>
        {/* Only for a ticker the installed broker is actually quoting. Every
            other row leaves it out rather than showing a dash that would read
            as "unchanged". */}
        {quote && (
          <span
            className={cn(
              'block',
              quote.change24h >= 0 ? 'text-up' : 'text-down',
            )}
          >
            {formatMove(quote.change24h)}
          </span>
        )}
      </span>
    </Link>
  )
}

// ── Listings ────────────────────────────────────────────────────────

/**
 * The forward listings pipeline.
 *
 * The whole provider window, because a quarter of listings is a few dozen rows
 * and cutting it to a week would usually show nothing. An empty answer here is
 * a genuine drought and says so.
 */
function IpoView() {
  const { t } = useTranslation()
  const { data, isLoading, unavailable } = useIpoCalendar()

  const entries = data?.entries ?? []
  const shown = entries.slice(0, MAX_ROWS)
  const groups = groupIposByDate(shown)

  if (unavailable) return <IpoUnavailableState reason={unavailable} />
  if (isLoading) return <LoadingRows />
  if (groups.length === 0) {
    return (
      <PaneEmpty
        body={t('earningsCalendar.ipo.noneBody')}
        icon={Rocket}
        title={t('earningsCalendar.ipo.noneTitle')}
      />
    )
  }

  return (
    <div className="h-full overflow-y-auto">
      {groups.map((group) => (
        <NamedDay date={group.date} key={group.date}>
          <div className="grid gap-x-6 gap-y-2 @min-[46rem]/pane:grid-cols-2">
            {group.entries.map((entry) => (
              <IpoRow entry={entry} key={entry.symbol} />
            ))}
          </div>
        </NamedDay>
      ))}
      {entries.length > shown.length && (
        <p className={cn('py-2', PANE_FOOTNOTE)}>
          {t('earningsCalendar.ipo.capped', {
            shown: shown.length,
            total: entries.length,
          })}
        </p>
      )}
    </div>
  )
}

/**
 * One upcoming listing.
 *
 * No chart link and no logo: the symbol does not trade yet, so there is no tape
 * behind it and no brand asset keyed to it. Linking a row that lands on an
 * empty chart would be worse than not linking it.
 */
function IpoRow({ entry }: { entry: IpoCalendarEntry }) {
  const { t } = useTranslation()
  const range = formatIpoPriceRange(
    entry.priceRangeLow,
    entry.priceRangeHigh,
    entry.currency,
  )

  return (
    <div className="flex items-start gap-3 leading-tight">
      <p className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-semibold">
          {entry.name}
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">
          {[entry.symbol, entry.exchange].filter(Boolean).join(', ')}
        </span>
      </p>
      <p className="shrink-0 pt-px text-right font-mono text-[12.5px] tabular-nums">
        {/* Most of a forward calendar has not priced. That is a stated
            absence, never a $0.00 range. */}
        {range.kind === 'unknown' ? (
          <span className="font-sans text-[12px] text-muted-foreground">
            {t('earningsCalendar.ipo.priceTbd')}
          </span>
        ) : range.kind === 'single' ? (
          range.value
        ) : (
          t('earningsCalendar.ipo.range', { low: range.low, high: range.high })
        )}
      </p>
    </div>
  )
}

// ── Shared pieces ───────────────────────────────────────────────────

/** 'Today' or 'Tomorrow', or nothing for a day that is only a date. */
function useDayName(date: string): string | null {
  const { t } = useTranslation()
  const kind = calendarDayKind(date, useNewYorkDay())
  if (kind === 'today') return t('earningsCalendar.today')
  return kind === 'tomorrow' ? t('earningsCalendar.tomorrow') : null
}

function NamedDay({
  date,
  children,
}: {
  date: string
  children: React.ReactNode
}) {
  const { i18n } = useTranslation()
  return (
    <CalendarDay date={date} locale={i18n.language} name={useDayName(date)}>
      {children}
    </CalendarDay>
  )
}

/**
 * Before the bell, after the close, or nobody said.
 *
 * The third one is spelled out rather than left as an unheaded remainder,
 * because a reader who has just scanned two named groups would otherwise read
 * the rows below them as belonging to the last name. A day where no source
 * stated a slot is one group, and naming that would put a caveat over every
 * row instead.
 */
function SlotName({
  group,
  slots,
  className,
}: {
  group: EarningsSlotGroup
  slots: number
  className?: string
}) {
  const { t } = useTranslation()
  if (slots === 1 && group.slot === 'unstated') return null
  return (
    <p
      className={cn(
        'truncate px-1.5 pt-1.5 pb-1 text-[12px] leading-none text-muted-foreground',
        className,
      )}
    >
      {t(`earningsCalendar.slots.${group.slot}`)}
    </p>
  )
}

/** The consensus, or a stated absence. Never a zero: the street publishes a
 *  number for the names it covers and nothing for the rest. */
function Estimate({ entry }: { entry: EarningsCalendarEntry }) {
  const { t } = useTranslation()
  const estimate = formatMoneyPrecise(entry.epsEstimate, entry.currency)
  return (
    estimate ?? (
      <span className="font-sans text-[12px] font-normal text-muted-foreground">
        {t('earningsCalendar.noEstimate')}
      </span>
    )
  )
}

function useEntryAbout(entry: EarningsCalendarEntry): string {
  const { t, i18n } = useTranslation()
  const period = quarterLabel(entry.fiscalDateEnding, i18n.language)
  return [entry.name, period && t('earningsCalendar.quarterTo', { period })]
    .filter(Boolean)
    .join(', ')
}

function useChartLink(symbol: string) {
  const resolveMarket = usePreferredMarketResolver()
  return chartLinkProps(
    entryToMarketRef({ symbol, assetClass: 'stocks' }, resolveMarket('stocks')),
  )
}

function formatMove(percent: number): string {
  return `${percent >= 0 ? '+' : ''}${percent.toFixed(2)}%`
}

/**
 * The three ways there is no calendar that are not about the window.
 * `not_configured` keeps the sentence the pane shipped with: a build with no
 * provider genuinely has no earnings feed.
 */
function UnavailableState({ reason }: { reason: FundamentalsUnavailable }) {
  const { t } = useTranslation()

  if (reason === 'rate_limited') {
    return (
      <PaneEmpty
        body={t('earningsCalendar.providerBusyBody')}
        icon={CalendarDays}
        title={t('earningsCalendar.providerBusyTitle')}
      />
    )
  }
  if (reason === 'upstream_error' || reason === 'pending') {
    return (
      <PaneEmpty
        body={t('earningsCalendar.providerErrorBody')}
        icon={CalendarDays}
        title={t('earningsCalendar.providerErrorTitle')}
      />
    )
  }
  return (
    <PaneEmpty
      body={t('earningsCalendar.emptyBody')}
      icon={CalendarDays}
      title={t('earningsCalendar.emptyTitle')}
    />
  )
}

/** The same three provider states, in the listings pipeline's own words. */
function IpoUnavailableState({ reason }: { reason: FundamentalsUnavailable }) {
  const { t } = useTranslation()

  if (reason === 'rate_limited') {
    return (
      <PaneEmpty
        body={t('earningsCalendar.providerBusyBody')}
        icon={Rocket}
        title={t('earningsCalendar.ipo.providerBusyTitle')}
      />
    )
  }
  if (reason === 'upstream_error' || reason === 'pending') {
    return (
      <PaneEmpty
        body={t('earningsCalendar.providerErrorBody')}
        icon={Rocket}
        title={t('earningsCalendar.ipo.providerErrorTitle')}
      />
    )
  }
  return (
    <PaneEmpty
      body={t('earningsCalendar.ipo.emptyBody')}
      icon={Rocket}
      title={t('earningsCalendar.ipo.emptyTitle')}
    />
  )
}

function LoadingRows() {
  return (
    <div className="space-y-2 py-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <div className="flex items-center gap-2.5" key={i}>
          <span className="size-7 shrink-0 animate-pulse rounded-[8px] bg-well" />
          <span
            className="h-3.5 animate-pulse rounded bg-well"
            style={{ width: `${58 - ((i * 13) % 30)}%` }}
          />
        </div>
      ))}
    </div>
  )
}
