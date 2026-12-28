// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Macro releases by the clock.
 *
 * The App Server compiles this window from the agencies' own publication
 * schedules (BLS, BEA, the FOMC calendar, Census), so the rows are the
 * government's, not a vendor's copy of them.
 *
 * There is no CONSENSUS figure, and there will not be one until someone
 * licenses that data: the street's forecast is a paid product and no free
 * source publishes it. What the server can fill, it does. Actual and prior come
 * from the agencies' own APIs after the print, and the third figure is a
 * market-implied expectation derived from Kalshi contract pricing, which is a
 * live price rather than a survey median taken days earlier. It is labelled
 * Implied and the note under the list names Kalshi, never Consensus, because a
 * reader who knows the difference would be misled by the wrong word.
 *
 * Each release carries only the figures it has, each under its own name. A
 * release that has none is a title and a time, not a row of dashes. Order is
 * Actual, Implied, Prior: what happened, what was expected, then the context.
 *
 * The impact filter earns its place from the data: two thirds of a federal
 * calendar is county employment tables that nobody repositions on.
 *
 * Times are Eastern, labelled as Eastern in the header, because '08:30 ET' is
 * how every headline quotes CPI. The reader's own clock rides in the tooltip
 * rather than replacing it. Some rows carry no clock, and that is the feed
 * rather than a gap: FOMC minutes and the Census indicators are published as a
 * date. Those say so instead of inheriting a plausible time nobody could check.
 */
import { useEffect, useMemo, useState } from 'react'
import { CalendarRange } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import type { TFunction } from 'i18next'
import type { EconomicCalendarEntry } from '@pairlens/shared/instrument-types'

import type { FundamentalsUnavailable } from '@/lib/equities/unavailable'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { CalendarDay } from '@/components/equities/calendar-day'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PANE_FOOTNOTE, PaneEmpty } from '@/components/panes/pane-primitives'
import {
  DEFAULT_ECONOMIC_DAYS,
  useEconomicCalendar,
} from '@/hooks/use-economic-calendar'
import { useNewYorkDay } from '@/hooks/use-new-york-day'
import { calendarDayKind } from '@/lib/equities/new-york-day'
import { splitCountdown } from '@/lib/equities/session'
import {
  ECONOMIC_ZONE,
  filterByImportance,
  formatReleaseClock,
  groupEconomicByDate,
  nextEconomicRelease,
} from '@/lib/equities/economic-schedule'
import { exchangeZoneLabel } from '@/lib/equities/session-labels'

type ScopeId = 'week' | 'fortnight' | 'month'

const SCOPES: ReadonlyArray<ScopeId> = ['week', 'fortnight', 'month']

const SCOPE_DAYS: Record<ScopeId, number> = {
  week: 7,
  fortnight: DEFAULT_ECONOMIC_DAYS,
  month: 31,
}

/**
 * Which row is next only changes on the minute, so the whole pane re-renders
 * once a minute rather than on a clock tick. Nothing here streams.
 */
const NEXT_UP_REFRESH_MS = 60_000

export function EconomicCalendarPane() {
  const { t, i18n } = useTranslation()
  const [scope, setScope] = useState<ScopeId>('fortnight')
  const [highOnly, setHighOnly] = useState(false)
  const nowMs = useMinuteClock()
  const today = useNewYorkDay()

  const { data, isLoading, unavailable } = useEconomicCalendar({
    days: SCOPE_DAYS[scope],
  })

  const all = data?.entries ?? []
  const entries = useMemo(
    () => filterByImportance(all, highOnly ? 'high' : 'low'),
    [all, highOnly],
  )
  const groups = useMemo(() => groupEconomicByDate(entries), [entries])
  const nextId = useMemo(
    () => nextEconomicRelease(entries, nowMs),
    [entries, nowMs],
  )
  // How long until the next one prints, computed once for the one row that
  // shows it. Minute resolution, because that is the cadence the clock above
  // ticks at and a stale second hand reads as broken.
  const countdown = useMemo(() => {
    const next = entries.find((entry) => entry.id === nextId)
    if (!next || next.releaseMs === null) return null
    return countdownLabel(t, next.releaseMs - nowMs)
  }, [entries, nextId, nowMs, t])
  const zone = useMemo(() => exchangeZoneLabel(nowMs, ECONOMIC_ZONE), [nowMs])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {t('economicCalendar.zoneTime', { zone })}
      </PaneHeaderMetric>

      {/* Two questions, two groups. They wrap rather than squeeze. */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-1 gap-y-0.5 py-1">
        <div
          aria-label={t('economicCalendar.impactLabel')}
          className="flex"
          role="group"
        >
          <Pick on={!highOnly} onClick={() => setHighOnly(false)}>
            {t('economicCalendar.impactAll')}
          </Pick>
          <Pick on={highOnly} onClick={() => setHighOnly(true)}>
            {t('economicCalendar.impactHigh')}
          </Pick>
        </div>
        <div
          aria-label={t('economicCalendar.scopeLabel')}
          className="flex"
          role="group"
        >
          {SCOPES.map((id) => (
            <Pick key={id} on={scope === id} onClick={() => setScope(id)}>
              {t(`economicCalendar.scopes.${id}`)}
            </Pick>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {unavailable ? (
          <UnavailableState reason={unavailable} />
        ) : isLoading ? (
          <LoadingRows />
        ) : groups.length === 0 ? (
          <PaneEmpty
            body={t(
              highOnly
                ? 'economicCalendar.noneHighBody'
                : `economicCalendar.noneInWindowBody.${scope}`,
            )}
            icon={CalendarRange}
            title={t('economicCalendar.noneInWindowTitle')}
          />
        ) : (
          <>
            {groups.map((group) => {
              const kind = calendarDayKind(group.date, today)
              return (
                <CalendarDay
                  date={group.date}
                  key={group.date}
                  locale={i18n.language}
                  name={
                    kind === 'today'
                      ? t('economicCalendar.today')
                      : kind === 'tomorrow'
                        ? t('economicCalendar.tomorrow')
                        : null
                  }
                >
                  <div className="grid gap-3">
                    {group.entries.map((entry) => (
                      <Release
                        countdown={entry.id === nextId ? countdown : null}
                        entry={entry}
                        key={entry.id}
                      />
                    ))}
                  </div>
                </CalendarDay>
              )
            })}
            <p className={cn('py-2.5 text-pretty', PANE_FOOTNOTE)}>
              {t('economicCalendar.sourceNote')}
            </p>
          </>
        )}
      </div>
    </div>
  )
}

function Pick({
  on,
  onClick,
  children,
}: {
  on: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      aria-pressed={on}
      className={cn(PICK, 'px-2', on && PICK_ON)}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  )
}

/**
 * 'in 41m' — how long until the next release prints.
 *
 * Two units at most, and never seconds: the pane's clock ticks once a minute,
 * so a second hand here would be wrong for fifty-nine seconds out of sixty.
 */
function countdownLabel(t: TFunction, ms: number): string {
  const { days, hours, minutes } = splitCountdown(ms)
  if (days > 0) return t('economicCalendar.countdownDh', { days, hours })
  if (hours > 0) return t('economicCalendar.countdownHm', { hours, minutes })
  return t('economicCalendar.countdownM', { minutes })
}

/** Now, to the minute. Nothing in this pane needs finer, and it costs a timer. */
function useMinuteClock(): number {
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), NEXT_UP_REFRESH_MS)
    return () => clearInterval(id)
  }, [])
  return nowMs
}

/**
 * One release: what it is, who prints it and when, and the figures it has.
 *
 * High impact is a chip because it is the one thing worth finding while
 * scrolling a month; medium says so in words beside the agency; low says
 * nothing on screen and still says it to a screen reader.
 */
function Release({
  countdown,
  entry,
}: {
  /** Non-null only on the next release: 'in 41m'. */
  countdown: string | null
  entry: EconomicCalendarEntry
}) {
  const { t } = useTranslation()
  const clock =
    entry.releaseMs === null
      ? t('economicCalendar.allDay')
      : formatReleaseClock(entry.releaseMs)
  // The reader's own clock, only in the tooltip: the row states the schedule
  // in the zone the schedule is written in.
  const localTime =
    entry.releaseMs === null
      ? undefined
      : new Date(entry.releaseMs).toLocaleString()
  const impact = t(`economicCalendar.impact.${entry.importance}`)
  const high = entry.importance === 'high'

  return (
    <article className="min-w-0">
      <h4
        className={cn(
          'text-[13.5px] leading-tight text-pretty',
          entry.importance === 'low' ? 'font-medium' : 'font-semibold',
        )}
      >
        {entry.title}
        {high && (
          <span className="ml-[7px] inline-flex h-[17px] items-center rounded-[5px] bg-raised px-1.5 align-[1px] text-[11px] leading-none font-semibold">
            {t('economicCalendar.high')}
          </span>
        )}
      </h4>
      <p
        className="mt-0.5 flex flex-wrap gap-x-2 text-[12px] leading-snug text-muted-foreground tabular-nums"
        title={localTime}
      >
        <span>
          {entry.source}, {clock}
        </span>
        {countdown && (
          <span className="font-semibold text-foreground">{countdown}</span>
        )}
        <span className={cn(entry.importance !== 'medium' && 'sr-only')}>
          {impact}
        </span>
      </p>
      {(entry.actual || entry.implied || entry.prior) && (
        <dl className="mt-1.5 flex flex-wrap gap-x-[18px] gap-y-1">
          <ReleaseFigure
            label={t('economicCalendar.columns.actual')}
            value={entry.actual}
          />
          <ReleaseFigure
            hint={
              entry.impliedSource
                ? t('economicCalendar.impliedFrom', {
                    source: entry.impliedSource,
                  })
                : t('economicCalendar.impliedHint')
            }
            label={t('economicCalendar.columns.implied')}
            value={entry.implied}
          />
          <ReleaseFigure
            label={t('economicCalendar.columns.prior')}
            quiet
            value={entry.prior}
          />
        </dl>
      )}
    </article>
  )
}

/**
 * One figure under its name, or nothing at all.
 *
 * A zero is forbidden: '0.0%' where nothing printed tells the reader something
 * false about the economy.
 */
function ReleaseFigure({
  label,
  value,
  hint,
  quiet = false,
}: {
  label: string
  value?: string
  hint?: string
  quiet?: boolean
}) {
  if (!value) return null
  return (
    <div title={hint}>
      <dt className="text-[11.5px] leading-tight text-muted-foreground">
        {label}
      </dt>
      <dd
        className={cn(
          'mt-0.5 font-mono text-[13px] leading-tight tabular-nums',
          quiet ? 'text-muted-foreground' : 'font-semibold',
        )}
      >
        {value}
      </dd>
    </div>
  )
}

/**
 * The three ways there is no calendar that are not about the window.
 * `not_configured` is a standalone build: the compiler lives on the App
 * Server, and a terminal with none has no agency schedules to read.
 */
function UnavailableState({ reason }: { reason: FundamentalsUnavailable }) {
  const { t } = useTranslation()

  if (reason === 'rate_limited') {
    return (
      <PaneEmpty
        body={t('economicCalendar.providerBusyBody')}
        icon={CalendarRange}
        title={t('economicCalendar.providerBusyTitle')}
      />
    )
  }
  if (reason === 'upstream_error') {
    return (
      <PaneEmpty
        body={t('economicCalendar.providerErrorBody')}
        icon={CalendarRange}
        title={t('economicCalendar.providerErrorTitle')}
      />
    )
  }
  return (
    <PaneEmpty
      body={t('economicCalendar.emptyBody')}
      icon={CalendarRange}
      title={t('economicCalendar.emptyTitle')}
    />
  )
}

/** The shape of what is coming: a day number, then titles and their lines. */
function LoadingRows() {
  return (
    <div>
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          className="grid grid-cols-[60px_minmax(0,1fr)] gap-x-2 py-2.5"
          key={i}
        >
          <span
            aria-hidden
            className="skeleton-shimmer h-6 w-7 rounded-md"
            style={{ '--skeleton-delay': `${i * 60}ms` } as React.CSSProperties}
          />
          <span className="grid gap-1.5">
            {[52 + ((i * 13) % 34), 30].map((width) => (
              <span
                aria-hidden
                className="skeleton-shimmer h-3 rounded-sm"
                key={width}
                style={
                  {
                    '--skeleton-delay': `${i * 60}ms`,
                    width: `${width}%`,
                  } as React.CSSProperties
                }
              />
            ))}
          </span>
        </div>
      ))}
    </div>
  )
}
