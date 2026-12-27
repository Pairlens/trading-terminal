// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * On the chart: when the post you are reading was written, and what the price
 * did since. Is this news, or is it an hour old and in the price already?
 *
 * It runs along as you scroll the page. The line is moved by hand, because a
 * chart that is being dragged moves it at every frame.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import { SiteLogo } from './site-logo'
import { usePairClass } from './use-subject'
import type { FastFinancialChartRef } from '@pairlens/fast-financial-charts/types'
import type { RefObject } from 'react'
import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import type { Bar } from '@/lib/web-panel/written'
import type { ReadingMark } from '@/lib/web-panel/reading-mark'
import { formatMove, moveClass } from '@/lib/format-move'
import { siteAt } from '@/lib/web-panel/address'
import { subjectOf } from '@/lib/web-panel/subject'
import { useReadingMark } from '@/lib/web-panel/reading-mark'
import { flagPlace, writtenAt } from '@/lib/web-panel/written'

type PageMarkProps = {
  chartRef: RefObject<FastFinancialChartRef | null>
  events: ChartEvents
  bars: ReadonlyArray<Bar>
  pairKey: string
  market: string
}

export function PageMark(props: PageMarkProps) {
  const mark = useReadingMark((state) => state.mark)
  return mark ? <Mark {...props} mark={mark} /> : null
}

function Mark({
  chartRef,
  events,
  bars,
  pairKey,
  market,
  mark,
}: PageMarkProps & { mark: ReadingMark }) {
  const { t, i18n } = useTranslation()
  const cls = usePairClass({ pairKey, market })
  const ours = subjectOf({ pairKey, market, cls }).key === mark.about
  const written = ours ? writtenAt(bars, mark.at, Date.now()) : null
  const line = useRef<HTMLDivElement>(null)
  const flag = useRef<HTMLSpanElement>(null)
  const index = written?.index ?? -1

  useEffect(() => {
    if (index < 0) return
    let frame = 0
    const place = () => {
      frame = 0
      const element = line.current
      const words = flag.current
      const chart = chartRef.current
      if (!element || !words || !chart) return
      const { viewport } = chart.getSnapshot({ includeSeries: false })
      const x = chart.timeToCoordinate(bars[index]?.ts ?? 0)
      const beside = bars[index > 0 ? index - 1 : index + 1]
      const nextX = beside ? chart.timeToCoordinate(beside.ts) : null
      const count = viewport.endIndex - viewport.startIndex + 1
      const wide =
        x !== null && nextX !== null ? Math.abs(x - nextX) * count : 0
      const shown = x !== null && x >= 0 && x <= wide
      element.style.visibility = shown ? '' : 'hidden'
      if (!shown) return
      const { side, shift } = flagPlace(x, wide, words.offsetWidth)
      element.style.transform = `translateX(${Math.round(x)}px)`
      element.dataset.side = side
      words.style.translate = shift ? `${Math.round(shift)}px` : ''
    }
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place)
    }
    place()
    const stop = events.subscribe(({ type }) => {
      if (type !== 'hover' && type !== 'crosshairMove') soon()
    })
    const watch = new ResizeObserver(soon)
    const chartBox = line.current?.parentElement
    if (chartBox) watch.observe(chartBox)
    return () => {
      stop()
      watch.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [bars, index, chartRef, events])

  if (!written) return null
  const site = siteAt(mark.url)
  const { since } = written
  return (
    <div
      ref={line}
      data-page-mark=""
      className="group/mark pointer-events-none absolute top-0 bottom-[26px] left-0 z-10 w-0 transition-transform duration-150 ease-settle motion-reduce:transition-none"
    >
      <span className="absolute top-9 bottom-0 -left-px w-0.5 bg-foreground" />
      <span
        ref={flag}
        className="absolute top-9 flex h-[30px] items-center gap-2 rounded-r-[9px] bg-raised pr-2.5 pl-1.5 text-[13px] font-semibold whitespace-nowrap text-foreground group-data-[side=left]/mark:-right-px group-data-[side=left]/mark:rounded-l-[9px] group-data-[side=left]/mark:rounded-r-none group-data-[side=right]/mark:-left-px"
      >
        {site && <SiteLogo site={site.id} className="size-[18px]" />}
        {t('webPane.written', { time: whenWritten(mark.at, i18n.language) })}
        {since !== null && (
          <span
            className={cn(
              'font-mono text-[12.5px] tabular-nums',
              moveClass(since),
            )}
          >
            {formatMove(since)}
          </span>
        )}
      </span>
    </div>
  )
}

/** The hour alone says it for as long as it cannot be another day's. */
function whenWritten(at: number, language: string): string {
  const recent = Date.now() - at < 20 * 3_600_000
  return new Intl.DateTimeFormat(language, {
    ...(recent ? {} : { day: 'numeric', month: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
  }).format(at)
}
