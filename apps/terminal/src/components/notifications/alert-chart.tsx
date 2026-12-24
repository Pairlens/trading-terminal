// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How often an alert would have rung, on the price it would have rung at.
 *
 * A level is a line you drag, with a bell wherever the price would have set it
 * off. A move has no line: each block is as wide as the time it took and as
 * tall as the price went.
 */
import { BellRing } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Skeleton } from '@pairlens/ui/components/ui/skeleton'

import type { ReactNode } from 'react'
import type { AlertReplay } from './use-alert-replay'
import type { AlertBar, Ring } from '@/lib/notifications/rehearsal'
import { niceTicks, tickText } from '@/components/bots/trade-picture'
import { useScrub } from '@/components/chrome/use-scrub'
import { shortMoment } from '@/lib/format-time'
import { readAmount } from '@/lib/read-number'
import { plainNumber } from '@/lib/workflows/step-text'

export type ChartLevel = {
  price: number
  way: 'above' | 'below'
  /** Right before the first change. */
  onStart?: () => void
  /** `held` while it is still being dragged. */
  onChange: (price: number, held: boolean) => void
}

type Range = { low: number; high: number }

/** Bells closer than this, in percent of the chart, are drawn as one. */
const BELL_ROOM = 5
/** How far past the price a level may stretch the chart, in its own heights. */
const STRETCH = 2

function rangeOf(bars: ReadonlyArray<AlertBar>, level: number): Range {
  let low = Math.min(...bars.map((bar) => bar.low))
  let high = Math.max(...bars.map((bar) => bar.high))
  const span = Math.max(high - low, high * 0.004)
  if (level > 0) {
    low = Math.max(Math.min(low, level), low - span * STRETCH)
    high = Math.min(Math.max(high, level), high + span * STRETCH)
  }
  const room = Math.max(high - low, high * 0.004) * 0.08
  return { low: low - room, high: high + room }
}

/** One pixel of dragging, or the nearest round number under it. */
function grainOf({ low, high }: Range): number {
  const pixel = (high - low) / 420
  const power = 10 ** Math.floor(Math.log10(pixel))
  return Number(
    (([5, 2, 1].find((one) => one * power <= pixel) ?? 1) * power).toPrecision(
      1,
    ),
  )
}

type Bell = { x: number; count: number; price: number; when: Array<number> }

function bellsOf(rings: ReadonlyArray<Ring>, x: (index: number) => number) {
  const bells: Array<Bell> = []
  for (const { index, at, payload } of rings) {
    const last = bells.at(-1)
    if (last && x(index) - last.x < BELL_ROOM) {
      last.count += 1
      last.when.push(at)
    } else
      bells.push({
        x: x(index),
        count: 1,
        price: Number(payload.price),
        when: [at],
      })
  }
  return bells
}

export function AlertCount({
  state,
  count,
  title,
  children,
  className,
}: {
  state: AlertReplay['state']
  count: number
  title: string
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex min-w-0 shrink-0 items-end gap-3', className)}>
      {state === 'ready' ? (
        <span className="shrink-0 font-display text-[66px] leading-[.82] font-bold tracking-[-0.05em] tabular-nums">
          {count}
        </span>
      ) : (
        <Skeleton
          className={cn(
            'h-[50px] w-10 shrink-0 rounded-xl',
            state === 'failed' && 'animate-none',
          )}
        />
      )}
      <p className="min-w-0 text-[13.5px] leading-[1.35] text-muted-foreground">
        <b className="block font-semibold text-foreground">{title}</b>
        {children}
      </p>
    </div>
  )
}

export function AlertChart({
  replay,
  level,
  venue,
  pair,
  className,
}: {
  replay: AlertReplay
  level?: ChartLevel | null
  venue: string
  pair: string
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const { bars, rings, state, retry } = replay
  /** The chart must not move away from under the hand. */
  const [held, setHeld] = useState<Range | null>(null)
  const range = useMemo(
    () => held ?? (bars.length > 0 ? rangeOf(bars, level?.price ?? 0) : null),
    [held, bars, level?.price],
  )
  const bells = useMemo(
    () => bellsOf(rings, (index) => ((index + 0.5) / bars.length) * 100),
    [rings, bars.length],
  )

  if (state === 'failed' || state === 'loading' || !range)
    return (
      <div
        className={cn(
          'grid min-h-0 flex-1 place-items-center p-6 text-center',
          className,
        )}
      >
        {state === 'failed' ? (
          <div className="grid max-w-[34ch] justify-items-center gap-3 text-[13px] text-pretty text-muted-foreground">
            <p>{t('notifications.write.noCandles', { pair, venue })}</p>
            <Button variant="outline" onClick={retry}>
              {t('common.retry')}
            </Button>
          </div>
        ) : null}
      </div>
    )

  const { low, high } = range
  const x = (index: number) => ((index + 0.5) / bars.length) * 100
  const y = (price: number) => ((high - price) / (high - low)) * 100
  const ticks = niceTicks(low, high, 5)
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 0
  const inside = level ? Math.min(high, Math.max(low, level.price)) : 0
  const line = bars
    .map(
      (bar, index) =>
        `${index === 0 ? 'M' : 'L'}${(x(index) * 10).toFixed(1)} ${(y(bar.close) * 10).toFixed(1)}`,
    )
    .join('')

  return (
    <div className={cn('relative min-h-[180px] flex-1', className)}>
      <div className="absolute inset-0 right-[66px]">
        {level && level.price > 0 ? (
          <i
            className="absolute inset-x-0 bg-(--section)/16"
            style={
              level.way === 'above'
                ? { top: 0, height: `${y(inside)}%` }
                : { top: `${y(inside)}%`, bottom: 0 }
            }
          />
        ) : null}
        {level
          ? null
          : rings.map((ring) => {
              const over = bars.slice(ring.from, ring.index + 1)
              const top = y(Math.max(...over.map((bar) => bar.high)))
              const end = y(Math.min(...over.map((bar) => bar.low)))
              return (
                <i
                  key={ring.at}
                  className="absolute rounded-[5px] bg-(--section)/32"
                  style={{
                    left: `${x(ring.from) - 50 / bars.length}%`,
                    width: `${((ring.index - ring.from + 1) / bars.length) * 100}%`,
                    top: `${top}%`,
                    height: `${end - top}%`,
                  }}
                />
              )
            })}
        <svg
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          aria-hidden
          className="absolute inset-0 size-full"
        >
          <path
            d={line}
            fill="none"
            stroke="var(--foreground)"
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {ticks
          .filter((tick) => !level || Math.abs(y(tick) - y(inside)) > 5.5)
          .map((tick) => (
            <span
              key={tick}
              className="absolute left-[calc(100%+10px)] -translate-y-1/2 font-mono text-[11.5px] text-muted-foreground"
              style={{ top: `${y(tick)}%` }}
            >
              {tickText(tick, step)}
            </span>
          ))}
        {level && level.price > 0 && level.price === inside ? (
          <i
            className="absolute inset-x-0 h-[5px] -translate-y-1/2 rounded-full bg-(--section)"
            style={{ top: `${y(inside)}%` }}
          />
        ) : null}
        {bells.map((bell) => (
          <span
            key={bell.when[0]}
            title={bell.when
              .slice(0, 8)
              .map((at) => shortMoment(at, i18n.language))
              .join('\n')}
            className="absolute flex h-7 -translate-1/2 items-center gap-1 rounded-[9px] bg-foreground px-[7px] text-[13px] font-semibold text-background tabular-nums"
            style={{
              left: `${Math.min(97.5, Math.max(2.5, bell.x))}%`,
              top: `${y(level ? inside : bell.price)}%`,
            }}
          >
            <BellRing className="size-3.5" strokeWidth={2.25} />
            {bell.count > 1 ? bell.count : null}
          </span>
        ))}
      </div>
      {level && level.price > 0 ? (
        <LevelTag
          level={level}
          top={y(inside)}
          range={range}
          onHold={setHeld}
        />
      ) : null}
    </div>
  )
}

function LevelTag({
  level,
  top,
  range,
  onHold,
}: {
  level: ChartLevel
  top: number
  range: Range
  onHold: (range: Range | null) => void
}) {
  const { t } = useTranslation()
  const grain = grainOf(range)
  const { typing, handle, field } = useScrub({
    label: t('notifications.node.price'),
    value: level.price,
    text: plainNumber(level.price),
    read: readAmount,
    step: grain,
    min: Math.max(range.low, grain),
    max: range.high,
    soft: true,
    typedMin: 0,
    axis: 'y',
    pixels: (element) =>
      ((element.parentElement?.clientHeight ?? 420) * grain) /
      (range.high - range.low),
    onStart: level.onStart,
    onChange: (price, held) => {
      if (held) onHold(range)
      level.onChange(price, held)
    },
    onDragged: (price) => {
      onHold(null)
      level.onChange(price, false)
    },
  })
  return (
    <div
      {...handle}
      title={t('flow.dragToChange')}
      className="absolute right-0 z-[2] flex h-[30px] min-w-[62px] -translate-y-1/2 cursor-ns-resize touch-none items-center justify-center rounded-chip bg-(--section) px-2.5 text-[14.5px] font-semibold whitespace-nowrap text-ink tabular-nums outline-hidden select-none hover:brightness-108 focus-visible:ring-2 focus-visible:ring-ring"
      style={{ top: `${top}%` }}
    >
      {typing ? (
        <input {...field} className="w-20 bg-transparent outline-hidden" />
      ) : (
        plainNumber(level.price)
      )}
    </div>
  )
}
