// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The parts both clock panes draw.
 *
 * `session` is the wide discovery strip and `session-clock` is the one-row
 * version that heads the chart column; they say the same thing at two sizes, so
 * the phase chip, the countdown sentence and the day bar live here rather than
 * in two copies that drift apart on the day a half session proves one of them
 * wrong.
 */
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'
import type { TFunction } from 'i18next'

import type { MarketSessionDay } from '@pairlens/shared/instrument-types'

import type { SessionPhase, SessionState } from '@/lib/equities/session'
import { dayBarSegments, splitCountdown } from '@/lib/equities/session'
import { formatExchangeTime } from '@/lib/equities/session-labels'
import { isHalfDay } from '@/lib/equities/session-week'

/** Open is the one coloured state. Everything else is a step of the ground. */
function phaseChip(phase: SessionPhase): string {
  switch (phase) {
    case 'rth':
      return 'bg-field-green text-ink'
    case 'pre':
    case 'post':
      return 'bg-raised text-foreground'
    case 'closed':
      return 'bg-well text-muted-foreground'
  }
}

/** The dot beside a phase named in words. */
export function phaseDot(phase: SessionPhase): string {
  switch (phase) {
    case 'rth':
      return 'bg-field-green'
    case 'pre':
    case 'post':
      return 'bg-foreground'
    case 'closed':
      return 'bg-raised'
  }
}

export function phaseLabel(t: TFunction, phase: SessionPhase): string {
  switch (phase) {
    case 'rth':
      return t('session.stateOpen')
    case 'pre':
      return t('session.statePre')
    case 'post':
      return t('session.statePost')
    case 'closed':
      return t('session.stateClosed')
  }
}

/**
 * The same phase, attributed: 'Alpaca market open' rather than 'Market open'.
 *
 * The wide strip has room to say WHOSE market, and it should, because the
 * clock, the calendar and the half days all came from one broker's answer
 * rather than from a rule about US hours. The design writes 'US market open';
 * we write the venue, because the venue is what we actually know — a second
 * broker in another country would label its own hours correctly with no change
 * here, which a hardcoded 'US' would not.
 *
 * The one-row clock pane keeps the bare `phaseLabel`: there is no room beside
 * an order ticket for an attribution the pair topbar already carries.
 */
export function phaseHeadline(
  t: TFunction,
  phase: SessionPhase,
  venue: string,
): string {
  if (!venue) return phaseLabel(t, phase)
  switch (phase) {
    case 'rth':
      return t('session.headlineOpen', { venue })
    case 'pre':
      return t('session.headlinePre', { venue })
    case 'post':
      return t('session.headlinePost', { venue })
    case 'closed':
      return t('session.headlineClosed', { venue })
  }
}

/**
 * The remaining time, in the largest two units that still mean something.
 *
 * Days appear only across a weekend or a holiday, seconds only in the last
 * hour: "opens in 2d 14h" and "closes in 4m 12s" are both readable, while
 * "opens in 62h 0m 12s" is a stopwatch nobody asked for.
 */
export function formatCountdown(t: TFunction, ms: number): string {
  const { days, hours, minutes, seconds } = splitCountdown(ms)
  if (days > 0) return t('session.durationDh', { days, hours })
  if (hours > 0) return t('session.durationHm', { hours, minutes })
  return t('session.durationMs', { minutes, seconds })
}

/** Time since something, which nobody reads to the second. */
export function formatElapsed(t: TFunction, ms: number): string {
  const { days, hours, minutes } = splitCountdown(ms)
  return days > 0 || hours > 0
    ? formatCountdown(t, ms)
    : t('session.durationM', { minutes })
}

/** 'Closes in 3h 12m' — the sentence, not just the number. */
export function countdownSentence(
  t: TFunction,
  state: SessionState,
  nowMs: number,
): string | null {
  if (state.nextBoundaryMs === null) return null
  const time = formatCountdown(t, state.nextBoundaryMs - nowMs)
  switch (state.nextBoundary) {
    case 'close':
      return t('session.closesIn', { time })
    case 'postClose':
      return t('session.afterHoursEndsIn', { time })
    case 'preOpen':
      return t('session.preMarketIn', { time })
    default:
      return t('session.opensIn', { time })
  }
}

export function SessionPhaseChip({ phase }: { phase: SessionPhase }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-pick px-2.5 text-[12.5px] font-semibold whitespace-nowrap',
        phaseChip(phase),
      )}
    >
      {phaseLabel(t, phase)}
    </span>
  )
}

/**
 * Pre-market, regular hours and after-hours as one bar, measured on the
 * venue's real hours.
 *
 * The marker is the whole point: a strip that shows the windows without saying
 * where you are in them is a legend, not a clock.
 */
export function SessionDayBar({
  day,
  nowMs,
  timeZone,
  className,
}: {
  day: MarketSessionDay
  nowMs: number
  timeZone: string
  className?: string
}) {
  const { t } = useTranslation()
  const segments = dayBarSegments(day, nowMs)
  const pct = (n: number) => `${(n * 100).toFixed(2)}%`
  const marks = [
    { at: day.preOpenMs, word: t('session.barPre') },
    { at: day.openMs, word: t('session.barOpen') },
    { at: day.closeMs, word: t('session.barClose') },
    { at: day.postCloseMs, word: t('session.barPost') },
  ].filter((mark) => mark.at !== undefined)

  return (
    <div className={cn('min-w-0', className)}>
      <div className="mb-1.5 flex justify-between gap-2 text-[11.5px] leading-none whitespace-nowrap text-muted-foreground tabular-nums">
        {marks.map(({ at, word }) => (
          <span key={word}>
            {formatExchangeTime(at!, timeZone)} {word}
          </span>
        ))}
      </div>

      <div className="relative h-2.5 rounded-full bg-raised">
        <span
          className="absolute inset-y-0 rounded-full bg-field-green"
          style={{ left: pct(segments.pre), width: pct(segments.rth) }}
        />
        {segments.nowFraction !== null && (
          <span
            aria-hidden
            className="absolute -inset-y-1 -ml-px w-[3px] rounded-full bg-foreground ring-2 ring-card"
            style={{ left: pct(segments.nowFraction) }}
          />
        )}
      </div>
    </div>
  )
}

/** 'Half day' when the auction is short: the reason the bar is not a template. */
export function HalfDayBadge({ day }: { day: MarketSessionDay }) {
  const { t } = useTranslation()
  if (!isHalfDay(day)) return null
  return (
    <span className="rounded-[6px] bg-solid px-1.5 py-0.5 text-[11.5px] leading-tight font-semibold whitespace-nowrap text-solid-foreground">
      {t('session.halfDay')}
    </span>
  )
}
