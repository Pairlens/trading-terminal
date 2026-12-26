// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Fear & Greed: the number as big as the screen allows, and its days as bars
 * your thumb slides back through.
 *
 * Bars and not a line, because a day has one reading and a line between two of
 * them claims hours nobody measured. The scale is always 0 to 100, never the
 * window's own extremes: a month between 48 and 52 was a calm one and has to
 * look like it. And no green or red anywhere, because greed is not profit.
 */
import { memo, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { FullScreenOverlay } from '../primitives/full-screen-overlay'
import { BLOCK_TITLE } from '../primitives/phone-kit'
import { ScreenNote } from '../primitives/screen-note'
import { MOODS, moodKey, useFearGreed } from '../lib/fear-greed'
import type { PointerEvent } from 'react'
import type { MobileOverlay } from '../mobile-focus-context'
import { haptic } from '@/lib/haptics'
import { formatRelativeTime } from '@/lib/format-time'

type Day = { value: number; label: string }

/** `timestamp` is unix seconds as a string on both feeds; be liberal anyway. */
function dayLabel(timestamp: string, language: string): string {
  const seconds = Number(timestamp)
  const date = new Date(Number.isFinite(seconds) ? seconds * 1000 : timestamp)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(language, { day: 'numeric', month: 'long' })
}

export default memo(function FearGreedScreen({
  onClose,
}: {
  overlay: Extract<MobileOverlay, { kind: 'fearGreed' }>
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const { data, isLoading, error } = useFearGreed()
  const latest = data?.latest ?? null

  // Oldest first: the feed hands back the newest first.
  const days = useMemo<Array<Day>>(
    () =>
      [...(data?.historical ?? [])].reverse().map((point) => ({
        value: point.value,
        label: dayLabel(point.timestamp, i18n.language),
      })),
    [data, i18n.language],
  )
  /** The day under the thumb. Null is today. */
  const [at, setAt] = useState<number | null>(null)
  const past = at !== null && at < days.length - 1 ? days[at] : undefined
  const value = past?.value ?? latest?.value ?? 0
  const mood = moodKey(value)

  const slideTo = (next: number | null) => {
    if (next === at) return
    const then = next === null ? latest?.value : days[next]?.value
    // A tick as the mood changes under the thumb, not one for every day.
    if (then !== undefined && moodKey(then) !== mood) haptic('selection')
    setAt(next)
  }

  return (
    <FullScreenOverlay onBack={onClose} title={t('fearGreed.title')}>
      {latest === null ? (
        <div className="px-4">
          <ScreenNote
            body={
              isLoading
                ? undefined
                : error
                  ? t('fearGreed.tryLater')
                  : t('fearGreed.willAppear')
            }
            title={
              isLoading
                ? t('common.loading')
                : error
                  ? t('fearGreed.failed')
                  : t('fearGreed.noData')
            }
          />
        </div>
      ) : (
        <div className="px-4">
          <p
            className="-ml-2 font-display leading-[0.8] font-semibold tracking-[-0.08em] tabular-nums"
            style={{
              fontSize:
                value > 99
                  ? 'min(46vw, 25svh, 200px)'
                  : 'min(56vw, 27svh, 224px)',
            }}
          >
            {value}
          </p>
          <div className="mt-4 mb-2.5 flex items-baseline justify-between gap-3">
            <p
              aria-live="polite"
              className="font-display text-[34px] leading-none font-semibold tracking-[-0.05em]"
            >
              {t(mood)}
            </p>
            <p className="shrink-0 text-right text-[14.5px] text-quiet">
              {past ? past.label : t('mobile.fearGreed.today')}
            </p>
          </div>

          {days.length > 1 ? (
            <DayBars at={at} days={days} onSlide={slideTo} />
          ) : null}
          <p className="mt-2 flex justify-between gap-3 text-[13px] text-quiet">
            <span>
              {days.length > 0
                ? t('mobile.fearGreed.historyLabel', { count: days.length })
                : t('mobile.fearGreed.noHistory')}
            </span>
            {days.length > 1 ? (
              <span>
                {at === null || !past
                  ? t('mobile.fearGreed.slide')
                  : t('mobile.fearGreed.daysAgo', {
                      count: days.length - 1 - at,
                    })}
              </span>
            ) : null}
          </p>

          <h3 className={cn(BLOCK_TITLE, 'mt-5 mb-2.5')}>
            {t('mobile.fearGreed.bucketsLabel')}
          </h3>
          <div aria-hidden className="flex h-4 gap-1">
            {MOODS.map((m) => (
              <i
                className={cn(
                  'rounded-[5px] transition-colors duration-200',
                  m.key === mood ? 'bg-foreground' : 'bg-raised',
                )}
                key={m.key}
                style={{ flex: m.to - m.from + 1 }}
              />
            ))}
          </div>
          <ul className="mt-2">
            {MOODS.map((m) => (
              <li
                className={cn(
                  'flex h-[27px] items-center justify-between text-[15px] transition-colors duration-200',
                  m.key === mood ? 'font-semibold' : 'text-quiet',
                )}
                key={m.key}
              >
                <span>{t(m.key)}</span>
                <span className="font-mono text-[13.5px] tabular-nums">
                  {t('mobile.fearGreed.range', { from: m.from, to: m.to })}
                </span>
              </li>
            ))}
          </ul>

          <p className="mt-5 text-[13px] leading-normal text-pretty text-quiet">
            {t('mobile.fearGreed.aboutBody')}
            {data?.fetchedAt ? (
              <span className="mt-2 block">
                {t('common.updated', {
                  time: formatRelativeTime(data.fetchedAt),
                })}
              </span>
            ) : null}
          </p>
        </div>
      )}
    </FullScreenOverlay>
  )
})

/** One bar per day. Slide along them, and let go to come back to today. */
function DayBars({
  days,
  at,
  onSlide,
}: {
  days: Array<Day>
  at: number | null
  onSlide: (at: number | null) => void
}) {
  const { t } = useTranslation()
  const held = useRef(false)
  const last = days.length - 1

  const slide = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width <= 0) return
    const share = (event.clientX - box.left) / box.width
    onSlide(Math.max(0, Math.min(last, Math.floor(share * days.length))))
  }
  const letGo = () => {
    held.current = false
    onSlide(null)
  }

  return (
    <div
      aria-label={t('mobile.fearGreed.chartAria')}
      aria-valuemax={last}
      aria-valuemin={0}
      aria-valuenow={at ?? last}
      aria-valuetext={`${days[at ?? last]?.label}, ${days[at ?? last]?.value}`}
      className="flex h-[clamp(96px,18svh,158px)] cursor-crosshair touch-none items-end gap-[1.5px] outline-none select-none focus-visible:ring-2 focus-visible:ring-ring"
      onBlur={() => onSlide(null)}
      onKeyDown={(event) => {
        const step =
          event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
        if (step === 0) return
        event.preventDefault()
        onSlide(Math.max(0, Math.min(last, (at ?? last) + step)))
      }}
      onPointerCancel={letGo}
      onPointerDown={(event) => {
        held.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
        slide(event)
      }}
      onPointerMove={(event) => {
        if (held.current || event.pointerType === 'mouse') slide(event)
      }}
      onPointerLeave={letGo}
      onPointerUp={letGo}
      role="slider"
      tabIndex={0}
    >
      {days.map((day, i) => (
        <i
          className={cn(
            'min-w-0 flex-1 rounded-[2px] bg-foreground',
            i === (at ?? last) ? 'opacity-100' : 'opacity-20',
          )}
          // Days have no id of their own, and never move.
          key={i}
          style={{ height: `${Math.max(2, day.value)}%` }}
        />
      ))}
    </div>
  )
}
