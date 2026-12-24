// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where the trading day is.
 *
 * It leads the stocks board because a stock desk's first question is not "what
 * is moving" but "is it open, and how long have I got", and the answer is the
 * broker's, never a 9:30 literal. Half days and holidays are the whole reason
 * this pane exists rather than a label, so with room it draws the days that
 * follow on one axis and lets the short one look short. In a cell only a strip
 * tall it is one row: the phase, the time left and today's bar.
 *
 * The benchmark figures are index ETFs named by their own tickers, not
 * indices. The broker quotes SPY; it does not quote the S&P 500, and printing
 * '5,612.40 S&P 500' off an ETF price would be a number from a different
 * instrument.
 */
import { Clock, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'

import { cn } from '@pairlens/ui'
import type { TFunction } from 'i18next'

import type { BulkQuote } from '@/hooks/use-bulk-ticker-quotes'
import type { EquitySession } from '@/hooks/use-equity-session'
import type {
  SessionBoundary,
  SessionPhase,
  SessionState,
} from '@/lib/equities/session'
import type { SessionAxis, SessionWeekDay } from '@/lib/equities/session-week'
import { PaneCredentialsRequired } from '@/components/layout/pane-credentials-required'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { Figure, LeadNumber } from '@/components/panes/figures'
import { NoticeWeek, paneNoticeButton } from '@/components/panes/pane-notice'
import { PaneEmpty, PaneErrorBanner } from '@/components/panes/pane-primitives'
import {
  HalfDayBadge,
  SessionDayBar,
  countdownSentence,
  formatCountdown,
  formatElapsed,
  phaseDot,
  phaseHeadline,
} from '@/components/equities/session-pieces'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { useEquitySession } from '@/hooks/use-equity-session'
import { useRoom } from '@/hooks/use-room'
import { formatMoneyPrecise } from '@/lib/equities/company-format'
import { dayEndMs, dayStartMs, sessionLead } from '@/lib/equities/session'
import {
  formatExchangeDay,
  formatExchangeTime,
  formatWeekDay,
  zoneCity,
} from '@/lib/equities/session-labels'
import {
  axisFraction,
  isHalfDay,
  minutesLabel,
  sessionAxis,
  sessionWeek,
} from '@/lib/equities/session-week'
import { usHolidayOn } from '@/lib/equities/us-holidays'

/** Broad-market ETFs, in the order a US desk reads them. */
const BENCHMARKS = ['SPY', 'QQQ', 'IWM', 'DIA']

type Benchmark = { symbol: string; quote: BulkQuote }

export function SessionPane() {
  const { t } = useTranslation()
  const session = useEquitySession({ tick: true })
  const { state, nowMs, timeZone, venue, gate, venueLabel, isPending, error } =
    session
  const quotes = useBulkTickerQuotes()
  const [room, roomy] = useRoom({ height: 230, width: 320 })

  if (!venue) {
    return (
      <PaneEmpty
        action={
          <Link to="/plugins" {...paneNoticeButton()}>
            {t('session.noVenueAction')}
          </Link>
        }
        body={t('session.noVenueBody')}
        icon={Clock}
        title={t('session.noVenueTitle')}
      />
    )
  }

  if (gate !== 'ok') {
    return (
      <PaneCredentialsRequired
        market={venue.market}
        says={{
          title: t('session.connectTitle'),
          body: t('session.connectBody', { venue: venueLabel }),
          art: <NoticeWeek />,
        }}
        state={gate}
        venueLabel={venueLabel}
      />
    )
  }

  if (!state) {
    return isPending ? (
      <div className="flex h-full items-center justify-center gap-2">
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
        <p className="text-[13px] text-muted-foreground">
          {t('session.loading')}
        </p>
      </div>
    ) : (
      <PaneEmpty
        body={error ?? t('session.unavailableBody')}
        icon={Clock}
        title={t('session.unavailableTitle')}
      />
    )
  }

  const benchmarks = BENCHMARKS.flatMap((symbol): Array<Benchmark> => {
    const quote = quotes.get(symbol)
    return quote ? [{ symbol, quote }] : []
  })

  return (
    <div className="flex h-full min-h-0 flex-col" ref={room}>
      <PaneHeaderMetric>
        {t('session.zoneTime', {
          city: zoneCity(timeZone),
          time: formatExchangeTime(nowMs, timeZone),
        })}
      </PaneHeaderMetric>
      {error && <PaneErrorBanner message={error} venue={venueLabel} />}
      {roomy ? (
        <SessionBoard benchmarks={benchmarks} session={session} state={state} />
      ) : (
        <SessionStrip benchmarks={benchmarks} session={session} state={state} />
      )}
    </div>
  )
}

type ViewProps = {
  session: EquitySession
  state: SessionState
  benchmarks: Array<Benchmark>
}

// ── With room ───────────────────────────────────────────────────────

function SessionBoard({ session, state, benchmarks }: ViewProps) {
  const { t } = useTranslation()
  const { days, nowMs, timeZone, venueLabel } = session
  const times = sessionLead(state, nowMs)
  const week = sessionWeek(days, nowMs)
  const axis = sessionAxis(
    week.flatMap((row) => row.day ?? []),
    timeZone,
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pt-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="mb-2.5 flex items-center gap-2 text-[14px] leading-none text-muted-foreground">
            {leadLabel(t, state.phase, times?.lead.boundary, venueLabel)}
            {state.day && <HalfDayBadge day={state.day} />}
          </p>
          {times ? (
            <LeadNumber className="text-[clamp(44px,11.5cqi,78px)]">
              {formatCountdown(t, times.lead.ms)}
            </LeadNumber>
          ) : (
            <p className="text-[15px] font-semibold">
              {t('session.noSchedule')}
            </p>
          )}
        </div>

        <div className="ml-auto flex flex-col items-end gap-3 pb-1">
          {times?.aside && (
            <div className="text-right">
              <p className="mb-1.5 text-[12.5px] leading-none text-muted-foreground">
                {asideLabel(t, times.aside.boundary)}
              </p>
              <Figure>{formatCountdown(t, times.aside.ms)}</Figure>
            </div>
          )}
          {benchmarks.length > 0 && <Benchmarks rows={benchmarks} />}
        </div>
      </div>

      {axis ? (
        <>
          {/* Tall when there is room, never thinner than a finger. */}
          <div
            className="mt-6 grid min-h-0 flex-1 auto-rows-[minmax(30px,1fr)] gap-2"
            style={{ maxHeight: week.length * 49 - 8 }}
          >
            {week.map((row) => (
              <WeekRow
                axis={axis}
                key={row.date}
                nowMs={nowMs}
                row={row}
                timeZone={timeZone}
              />
            ))}
          </div>
          <AxisLabels axis={axis} />
        </>
      ) : (
        <p className="mt-5 text-[12.5px] text-muted-foreground">
          {t('session.clockOnly')}
        </p>
      )}
    </div>
  )
}

const WEEK_GRID =
  'grid grid-cols-[84px_minmax(0,1fr)] gap-x-3 @min-[34rem]/pane:grid-cols-[104px_minmax(0,1fr)] @min-[34rem]/pane:gap-x-3.5'

/** One day: its name, what is special about it, and its hours. */
function WeekRow({
  row,
  axis,
  nowMs,
  timeZone,
}: {
  row: SessionWeekDay
  axis: SessionAxis
  nowMs: number
  timeZone: string
}) {
  const { t, i18n } = useTranslation()
  const { day } = row
  const morning =
    row.kind === 'now' && day && nowMs < (day.openMs + day.closeMs) / 2
  const at = (ms: number) => axisFraction(axis, ms, timeZone) * 100
  const span = (from: number, to: number) => ({
    left: `${at(from).toFixed(2)}%`,
    width: `${(at(to) - at(from)).toFixed(2)}%`,
  })

  return (
    <div className={cn(WEEK_GRID, 'min-h-0 items-center')}>
      <p className="min-w-0 leading-tight">
        <span className="block truncate font-display text-[15px] font-semibold tracking-[-0.02em]">
          {formatWeekDay(row.date, i18n.language)}
        </span>
        <span className="block truncate text-[12px] text-muted-foreground">
          {dayNote(t, row, nowMs, timeZone)}
        </span>
      </p>

      <div
        className={cn(
          'relative h-full rounded-chip bg-well',
          row.kind === 'past' && 'opacity-45',
        )}
      >
        {day ? (
          <>
            <span
              className="absolute inset-y-0 rounded-chip bg-raised"
              style={span(dayStartMs(day), dayEndMs(day))}
            />
            <span
              className={cn(
                'absolute inset-y-0 flex items-center overflow-hidden rounded-chip bg-field-green px-3 text-[13px] font-semibold whitespace-nowrap text-ink',
                // Out of the way of the line that says where we are.
                morning && 'justify-end',
              )}
              style={span(day.openMs, day.closeMs)}
            >
              {row.kind !== 'past' &&
                (isHalfDay(day)
                  ? t('session.halfDay')
                  : t('session.stateOpen'))}
            </span>
            {row.kind === 'now' && (
              <span
                aria-hidden
                className="absolute -inset-y-1 -ml-px w-[3px] rounded-full bg-foreground ring-2 ring-card"
                style={{ left: `${at(nowMs).toFixed(2)}%` }}
              />
            )}
          </>
        ) : (
          <span className="flex h-full items-center pl-3.5 text-[13px] text-muted-foreground">
            {t('session.dayClosed')}
          </span>
        )}
      </div>
    </div>
  )
}

function AxisLabels({ axis }: { axis: SessionAxis }) {
  const last = axis.marks.length - 1
  return (
    <div aria-hidden className={cn(WEEK_GRID, 'mt-1.5 shrink-0')}>
      <span />
      <div className="relative h-4 text-[11.5px] leading-4 text-muted-foreground tabular-nums">
        {axis.marks.map((minutes, i) => (
          <span
            className={cn(
              'absolute',
              i === last ? '-translate-x-full' : i > 0 && '-translate-x-1/2',
              // A half day's early close is the one label two neighbours can
              // run into.
              i > 1 && i < last - 1 && 'hidden @min-[34rem]/pane:inline',
            )}
            key={minutes}
            style={{
              left: `${(((minutes - axis.start) / (axis.end - axis.start)) * 100).toFixed(2)}%`,
            }}
          >
            {minutesLabel(minutes)}
          </span>
        ))}
      </div>
    </div>
  )
}

function Benchmarks({ rows }: { rows: Array<Benchmark> }) {
  return (
    <div className="flex gap-4">
      {rows.map(({ symbol, quote }) => {
        // Percent already, and for a stock it is the move since the previous
        // close, which is the session number.
        const up = quote.change24h >= 0
        return (
          <p className="text-right text-[12px] leading-snug" key={symbol}>
            <span className="block text-muted-foreground">{symbol}</span>
            <span className="block font-mono font-semibold tabular-nums">
              {formatMoneyPrecise(quote.price)}
            </span>
            <span
              className={cn(
                'block font-mono tabular-nums',
                up ? 'text-up' : 'text-down',
              )}
            >
              {up ? '+' : ''}
              {quote.change24h.toFixed(2)}%
            </span>
          </p>
        )
      })}
    </div>
  )
}

/** Says whose market it is: the hours came from one broker's answer. */
function leadLabel(
  t: TFunction,
  phase: SessionPhase,
  boundary: SessionBoundary | undefined,
  venue: string,
): string {
  const where = phaseHeadline(t, phase, venue)
  switch (boundary) {
    case 'close':
      return t('session.leadCloses', { where })
    case 'postClose':
      return t('session.leadEnds', { where })
    case 'open':
    case 'preOpen':
      return t('session.leadOpens', { where })
    default:
      return where
  }
}

function asideLabel(t: TFunction, boundary: SessionBoundary): string {
  switch (boundary) {
    case 'preOpen':
      return t('session.asidePre')
    case 'postClose':
      return t('session.asidePost')
    default:
      return t('session.asideOpens')
  }
}

function dayNote(
  t: TFunction,
  row: SessionWeekDay,
  nowMs: number,
  timeZone: string,
): string {
  const { day } = row
  if (!day) {
    const holiday =
      timeZone === 'America/New_York' ? usHolidayOn(row.date) : null
    return holiday ? t(`session.holidays.${holiday}`) : t('session.holiday')
  }
  if (row.kind === 'past') {
    return t('session.closedAgo', {
      time: formatElapsed(t, nowMs - dayEndMs(day)),
    })
  }
  if (row.kind === 'now' || isHalfDay(day)) {
    return t('session.closesAt', {
      time: formatExchangeTime(day.closeMs, timeZone),
    })
  }
  return row.kind === 'next' ? t('session.next') : t('session.fullDay')
}

// ── One row ─────────────────────────────────────────────────────────

function SessionStrip({ session, state, benchmarks }: ViewProps) {
  const { t, i18n } = useTranslation()
  const { nowMs, timeZone, venueLabel } = session
  const countdown = countdownSentence(t, state, nowMs)

  return (
    <div className="flex min-h-0 flex-1 items-center gap-6 py-1">
      <div className="flex shrink-0 items-center gap-2.5">
        <span
          className={cn(
            'size-2.5 shrink-0 rounded-full',
            phaseDot(state.phase),
          )}
        />
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[14px] leading-tight font-semibold">
            {phaseHeadline(t, state.phase, venueLabel)}
            {state.day && <HalfDayBadge day={state.day} />}
          </p>
          <p className="text-[12px] leading-snug text-muted-foreground tabular-nums">
            {countdown ?? t('session.noSchedule')}
          </p>
        </div>
      </div>

      <div className="min-w-0 flex-1">
        {state.day ? (
          <SessionDayBar day={state.day} nowMs={nowMs} timeZone={timeZone} />
        ) : state.nextDay ? (
          <div className="flex items-center gap-4">
            <p className="shrink-0 text-[12px] text-muted-foreground">
              {t('session.nextSession', {
                day: formatExchangeDay(
                  state.nextDay.openMs,
                  timeZone,
                  i18n.language,
                ),
              })}
            </p>
            <SessionDayBar
              className="flex-1 opacity-60"
              day={state.nextDay}
              nowMs={nowMs}
              timeZone={timeZone}
            />
          </div>
        ) : (
          <p className="text-[12px] text-muted-foreground">
            {t('session.clockOnly')}
          </p>
        )}
      </div>

      {benchmarks.length > 0 && (
        <div className="hidden shrink-0 @min-[48rem]/pane:block">
          <Benchmarks rows={benchmarks} />
        </div>
      )}
    </div>
  )
}
