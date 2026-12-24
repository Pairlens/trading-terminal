// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Fear and Greed with its past: one bar a day, today last.
 *
 * A gauge says 35. Ninety bars say that 35 is the calmest the market has been
 * in a month, which is the part that is worth a panel. Pointing at a day, or
 * dragging across them, turns the number into that day's; the three buttons
 * are the days people ask about.
 *
 * No red and no green: a mood is not money moving.
 */
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Gauge } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { usePluginFetch, usePluginQuery } from '@pairlens/plugin-sdk'
import type { FearGreedResponse } from '@pairlens/shared/instrument-types'

import type { FearGreedDay } from '@/lib/fear-greed'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import { classificationKey, fearGreedDays } from '@/lib/fear-greed'
import { formatRelativeTime } from '@/lib/format-time'
import { fetchFearGreedWithFallback } from '@/lib/public-market-data'

/** Days ago, and the words for it. Oldest first, the way the bars run. */
const AGO = [
  { days: 30, key: 'fearGreed.lastMonth' },
  { days: 7, key: 'fearGreed.lastWeek' },
  { days: 1, key: 'fearGreed.yesterday' },
] as const

/** Of a day's slot, how much its bar fills. */
const BAR_SHARE = 0.7

export function FearGreedPane() {
  const { t } = useTranslation()
  const apiFetch = usePluginFetch()

  const { data, isLoading, error } = usePluginQuery<FearGreedResponse>({
    queryKey: ['fear-greed'],
    queryFn: () => fetchFearGreedWithFallback(apiFetch),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  })

  const days = useMemo(() => fearGreedDays(data), [data])

  if (isLoading) {
    return (
      <div className="flex h-full flex-col gap-3 pt-3">
        <div className="h-10 w-32 animate-pulse rounded-chip bg-well" />
        <div className="max-h-[380px] min-h-10 flex-1 animate-pulse rounded-chip bg-well" />
      </div>
    )
  }

  if (error || days.length === 0) {
    return (
      <PaneEmpty
        icon={Gauge}
        title={error ? t('fearGreed.failed') : t('fearGreed.noData')}
        body={error ? t('fearGreed.tryLater') : t('fearGreed.willAppear')}
      />
    )
  }

  return <FearGreedHistory days={days} fetchedAt={data?.fetchedAt ?? null} />
}

function FearGreedHistory({
  days,
  fetchedAt,
}: {
  days: Array<FearGreedDay>
  fetchedAt: string | null
}) {
  const { t, i18n } = useTranslation()
  const last = days.length - 1
  // Null is today, whichever day that becomes while the panel is open.
  const [picked, setPicked] = useState<number | null>(null)
  const dragging = useRef(false)
  const at = picked === null ? last : Math.min(picked, last)
  const day = days[at]
  const today = at === last

  const top = Math.max(...days.map((d) => d.value), 1)
  const word = t(classificationKey(day.classification), day.classification)
  const date = today
    ? t('fearGreed.today')
    : new Date(day.at).toLocaleDateString(i18n.language, {
        day: 'numeric',
        month: 'long',
      })

  const pointTo = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const index = Math.floor(
      ((event.clientX - box.left) / box.width) * days.length,
    )
    setPicked(Math.min(last, Math.max(0, index)))
  }
  const rest = () => {
    dragging.current = false
    setPicked(null)
  }

  // Never narrower than the bar it stands on, and wider than one in a narrow
  // panel. Its travel is the width minus itself, which is how the bars are
  // laid out too.
  const width = `max(9px, ${((BAR_SHARE / days.length) * 100).toFixed(3)}%)`
  const left = `calc((100% - ${width}) * ${last === 0 ? 1 : at / last})`
  const step = last === 0 ? 0 : (days.length - BAR_SHARE) / last

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {today && fetchedAt
          ? t('common.updated', { time: formatRelativeTime(fetchedAt) })
          : date}
      </PaneHeaderMetric>

      <p className="mt-2.5 flex shrink-0 items-baseline gap-2.5">
        <span className="font-display text-[48px] leading-[0.8] font-semibold tracking-[-0.05em] @min-[560px]/pane:text-[64px]">
          {day.value}
        </span>
        <span className="truncate font-display text-[19px] leading-none font-semibold tracking-[-0.035em] @min-[560px]/pane:text-[26px]">
          {word}
        </span>
      </p>

      <div
        role="slider"
        tabIndex={0}
        aria-label={t('fearGreed.daysLabel', { count: days.length })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={day.value}
        aria-valuetext={`${day.value}, ${word}, ${date}`}
        className="relative mt-3 max-h-[380px] min-h-9 flex-1 cursor-crosshair touch-none rounded-[4px] outline-hidden select-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-4 focus-visible:ring-offset-card"
        onPointerDown={(event) => {
          dragging.current = true
          event.currentTarget.setPointerCapture(event.pointerId)
          pointTo(event)
        }}
        onPointerMove={(event) => {
          if (dragging.current || event.pointerType === 'mouse') pointTo(event)
        }}
        onPointerUp={rest}
        onPointerCancel={rest}
        onPointerLeave={rest}
        onBlur={rest}
        onKeyDown={(event) => {
          const to = {
            ArrowLeft: at - 1,
            ArrowRight: at + 1,
            Home: 0,
            End: last,
          }[event.key]
          if (to === undefined) return
          event.preventDefault()
          setPicked(Math.min(last, Math.max(0, to)))
        }}
      >
        <span
          aria-hidden
          className="fear-greed-mark absolute inset-y-0 rounded-[3px] bg-raised"
          style={{ left, width }}
        />
        <svg
          viewBox={`0 0 ${days.length} 100`}
          preserveAspectRatio="none"
          aria-hidden
          className="absolute inset-0 size-full overflow-visible text-foreground/35"
        >
          {days.map((d, i) => {
            const height = (d.value / top) * 100
            return (
              <rect
                key={d.at}
                className="fear-greed-bar"
                x={i * step}
                y={100 - height}
                width={BAR_SHARE}
                height={height}
                fill="currentColor"
                style={{ animationDelay: `${i * 4}ms` }}
              />
            )
          })}
        </svg>
        <span
          aria-hidden
          className="fear-greed-mark absolute bottom-0 rounded-[3px] bg-solid"
          style={{
            left,
            width,
            height: `${((day.value / top) * 100).toFixed(1)}%`,
          }}
        />
      </div>

      <div className="-mx-[7px] mt-2 flex shrink-0 flex-wrap justify-between">
        {AGO.filter((ago) => ago.days <= last).map((ago) => {
          const index = last - ago.days
          return (
            <button
              key={ago.days}
              type="button"
              className={cn(
                'h-6 cursor-pointer rounded-[7px] px-[7px] text-[12.5px] whitespace-nowrap text-muted-foreground outline-hidden transition-colors hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
                picked === index && 'bg-raised text-foreground',
              )}
              onPointerEnter={() => setPicked(index)}
              onPointerLeave={rest}
              onFocus={() => setPicked(index)}
              onBlur={rest}
              onClick={() => setPicked(index)}
            >
              {t(ago.key)}{' '}
              <b className="font-semibold text-foreground tabular-nums">
                {days[index].value}
              </b>
            </button>
          )
        })}
      </div>
    </div>
  )
}
