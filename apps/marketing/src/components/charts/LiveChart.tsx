// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// One chart made by the real library, with createChart, the way a page without a
// framework makes it. It is downloaded and drawn shortly before it scrolls into
// view. Without WebGL2 there is a drawing in its place.
import { useEffect, useRef, useState } from 'react'
import { themeOf } from './look'
import { SERIES, follow, history, watch } from './market'
import type { Chart, ChartOptions } from '@pairlens/fast-financial-charts'
import type { ReactNode } from 'react'
import type { Look } from './look'

export type LiveOptions = Partial<Omit<ChartOptions, 'series'>>

/** Below this a chart shows fewer bars, and a finger scrolls the page. */
export const isSmall = () => window.innerWidth < 861

export interface LiveChartProps {
  /** What it shows, for people who cannot see it. */
  label: string
  look: Look
  /** Read once, when the chart is made. A new `key` makes a new chart. */
  options?: LiveOptions
  /** Moves with the market of the page. */
  live?: boolean
  /** Runs on the finished chart, and may return what to stop with it. */
  onReady?: (chart: Chart) => void | (() => void)
  /** What to show without WebGL2. */
  children: ReactNode
}

export function LiveChart({
  label,
  look,
  options,
  live = true,
  onReady,
  children,
}: LiveChartProps) {
  const host = useRef<HTMLDivElement>(null)
  const [flat, setFlat] = useState(false)
  const latest = useRef({ look, options, live, onReady })
  latest.current = { look, options, live, onReady }

  useEffect(() => {
    const element = host.current
    if (!element) return
    let gone = false
    const stops: Array<() => void> = []
    let stopWatching: (() => void) | undefined

    const make = async () => {
      const { look: wears, options: more, live: moves } = latest.current
      const small = isSmall()
      try {
        const { createChart } = await import('@pairlens/fast-financial-charts')
        if (gone) return
        const chart = createChart(element, {
          series: [
            {
              id: SERIES,
              label: SERIES,
              bars: history(),
              color: wears.line,
              pricePrecision: 0,
            },
          ],
          timeframe: '1m',
          chartType: 'candles',
          indicators: [],
          theme: themeOf(wears),
          performance: { indicatorWorker: false, maxFps: 60 },
          interaction: {
            wheelZoom: false,
            dragPan: !small,
            keyboardShortcuts: false,
            drawingToolMode: 'single-use',
          },
          timeScale: { rightOffset: 2 },
          defaultViewport: { type: 'last-bars', bars: small ? 48 : 110 },
          ...more,
        })
        stops.push(chart.destroy)
        if (moves)
          stops.push(
            follow((tick) => {
              // It may show another market by now, and a trade in one it does
              // not show would add that to it.
              if (chart.seriesOrder().includes(tick.seriesId))
                chart.applyTick(tick)
            }),
          )
        const stop = latest.current.onReady?.(chart)
        if (stop) stops.push(stop)
      } catch {
        if (!gone) setFlat(true)
      }
    }

    let made = false
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !made) {
          made = true
          void make()
        }
        stopWatching?.()
        stopWatching =
          entry.isIntersecting && latest.current.live ? watch() : undefined
      },
      { rootMargin: '300px 0px' },
    )
    observer.observe(element)
    return () => {
      gone = true
      observer.disconnect()
      stopWatching?.()
      // The chart goes last, after everything that talks to it.
      stops.reverse().forEach((stop) => stop())
    }
  }, [])

  return (
    <>
      <div ref={host} className="charts-host" role="img" aria-label={label} />
      {flat && children}
    </>
  )
}
