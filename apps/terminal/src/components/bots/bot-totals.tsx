// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A bot's running totals. A total only moves when a trade does, so the line
 * goes in steps: a slope would show money arriving on days nothing happened.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { niceTicks, tickText } from './trade-picture'
import type { BotDayBucket } from './bot-series'
import type { PointerEvent } from 'react'
import { shortDay, shortMoment } from '@/lib/format-time'

type Total = { ts: number; value: number }

const PLOT = 'relative mr-[62px] min-h-[150px] flex-1'
const TICK =
  'absolute left-[calc(100%+8px)] -translate-y-1/2 font-mono text-[11.5px] leading-none text-muted-foreground'

/** Nothing to draw, said where the drawing would be. */
function Empty({ children }: { children: string }) {
  return (
    <p className="m-auto max-w-[44ch] px-4 py-10 text-center text-sm leading-[1.45] text-balance text-muted-foreground">
      {children}
    </p>
  )
}

/** The figure under the pointer. It stays inside the picture at both ends. */
function Reading({
  at,
  value,
  className,
  detail,
}: {
  at: number
  value: string
  className?: string
  detail: string
}) {
  return (
    <div
      className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-chip bg-float px-2.5 py-1.5 text-center whitespace-nowrap shadow-lg"
      style={{ left: `clamp(56px, ${at}%, calc(100% - 56px))` }}
    >
      <b
        className={cn(
          'block font-display text-[15px] leading-tight font-semibold tracking-[-0.02em] tabular-nums',
          className,
        )}
      >
        {value}
      </b>
      <span className="block text-xs text-muted-foreground">{detail}</span>
    </div>
  )
}

const pointerShare = (event: PointerEvent<HTMLElement>): number => {
  const box = event.currentTarget.getBoundingClientRect()
  return Math.max(0, Math.min(1, (event.clientX - box.left) / box.width))
}

export function TotalLine({
  label,
  points,
  span,
  signed,
  empty,
  money,
}: {
  label: string
  points: Array<Total>
  span: [number, number]
  /** It can go below zero, and which side of it matters. */
  signed: boolean
  empty: string
  money: (value: number) => string
}) {
  const { i18n } = useTranslation()
  const [at, setAt] = useState<number | null>(null)
  const [start, end] = span
  const [low, high] = useMemo(() => {
    let lo = 0
    let hi = 0
    for (const { value } of points) {
      lo = Math.min(lo, value)
      hi = Math.max(hi, value)
    }
    const pad = (hi - lo || 1) * 0.08
    return [lo < 0 ? lo - pad : 0, hi > 0 ? hi + pad : 0]
  }, [points])

  if (points.length === 0) return <Empty>{empty}</Empty>

  const x = (ts: number) => ((ts - start) / Math.max(1, end - start)) * 100
  const y = (value: number) => ((high - value) / (high - low)) * 100
  // Zero until the first trade, then level until the next one.
  let line = `M0 ${y(0).toFixed(2)}`
  for (const point of points) {
    line += `H${x(point.ts).toFixed(2)}V${y(point.value).toFixed(2)}`
  }
  line += 'H100'
  const last = points[points.length - 1].value
  const tone = !signed
    ? 'var(--foreground)'
    : last >= 0
      ? 'var(--up-fill)'
      : 'var(--down-fill)'
  const ticks = niceTicks(low, high)
  const reading =
    at === null
      ? null
      : (points.filter((point) => x(point.ts) <= at * 100).at(-1) ?? {
          ts: start,
          value: 0,
        })

  return (
    <div
      role="img"
      aria-label={`${label}: ${money(last)}`}
      className="flex min-h-0 flex-1 flex-col pb-2 select-none"
    >
      <div
        className={PLOT}
        onPointerMove={(event) => setAt(pointerShare(event))}
        onPointerLeave={() => setAt(null)}
      >
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          <path
            d={`${line}V${y(0).toFixed(2)}H0Z`}
            fill={tone}
            fillOpacity={0.18}
          />
          <path
            d={line}
            fill="none"
            stroke={tone}
            strokeWidth={2.5}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <i
          aria-hidden
          className="absolute inset-x-0 h-px bg-key"
          style={{ top: `${y(0)}%` }}
        />
        {ticks
          .filter((value) => y(value) > 3 && y(value) < 97)
          .map((value) => (
            <span
              key={value}
              aria-hidden
              className={TICK}
              style={{ top: `${y(value)}%` }}
            >
              {tickText(value, ticks[1] - ticks[0])}
            </span>
          ))}
        {reading && at !== null ? (
          <>
            <i
              aria-hidden
              className="absolute inset-y-0 w-px bg-foreground/40"
              style={{ left: `${at * 100}%` }}
            />
            <i
              aria-hidden
              className="absolute size-2.5 -translate-1/2 rounded-full bg-foreground ring-2 ring-card"
              style={{ left: `${at * 100}%`, top: `${y(reading.value)}%` }}
            />
            <Reading
              at={at * 100}
              value={money(reading.value)}
              className={
                !signed || reading.value === 0
                  ? undefined
                  : reading.value > 0
                    ? 'text-up'
                    : 'text-down'
              }
              detail={shortMoment(start + at * (end - start), i18n.language)}
            />
          </>
        ) : null}
      </div>
    </div>
  )
}

export function TradesPerDay({
  label,
  days,
  empty,
  money,
}: {
  label: string
  days: Array<BotDayBucket>
  empty: string
  money: (value: number) => string
}) {
  const { t, i18n } = useTranslation()
  const [at, setAt] = useState<number | null>(null)
  const most = Math.max(0, ...days.map((day) => day.trades))
  if (most === 0) return <Empty>{empty}</Empty>

  const ticks = niceTicks(0, most * 1.1).filter(Number.isInteger)
  const index =
    at === null ? null : Math.min(days.length - 1, Math.floor(at * days.length))
  const day = index === null ? null : days[index]
  // The day's name under every bar, or under as many as fit.
  const every = Math.max(1, Math.ceil(days.length / 10))

  return (
    <div
      role="img"
      aria-label={label}
      className="flex min-h-0 flex-1 flex-col pb-2 select-none"
    >
      <div
        className={cn(PLOT, 'flex items-end gap-[3px]')}
        onPointerMove={(event) => setAt(pointerShare(event))}
        onPointerLeave={() => setAt(null)}
      >
        {days.map((bucket, i) => (
          <i
            key={bucket.day}
            aria-hidden
            className={cn(
              'min-w-0 flex-1 rounded-[5px] transition-colors',
              bucket.trades === 0
                ? 'bg-well'
                : i === index
                  ? 'bg-foreground'
                  : 'bg-(--section-bots)',
            )}
            style={{
              height:
                bucket.trades === 0
                  ? 3
                  : `${(bucket.trades / (most * 1.1)) * 100}%`,
            }}
          />
        ))}
        {ticks.map((value) => (
          <span
            key={value}
            aria-hidden
            className={TICK}
            style={{ top: `${100 - (value / (most * 1.1)) * 100}%` }}
          >
            {value}
          </span>
        ))}
        {day && index !== null ? (
          <Reading
            at={((index + 0.5) / days.length) * 100}
            value={t('botsPage.page.dayTrades', { count: day.trades })}
            detail={`${shortDay(day.day, i18n.language)}, ${money(day.pnl)}`}
          />
        ) : null}
      </div>
      <div aria-hidden className="mt-1.5 mr-[62px] flex h-4 gap-[3px]">
        {days.map((bucket, i) => (
          <span
            key={bucket.day}
            className="relative min-w-0 flex-1 text-xs text-muted-foreground"
          >
            {i % every === 0 ? (
              <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">
                {shortDay(bucket.day, i18n.language)}
              </span>
            ) : null}
          </span>
        ))}
      </div>
    </div>
  )
}
