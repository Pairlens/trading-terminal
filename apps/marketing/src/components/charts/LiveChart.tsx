// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// One chart made by the real library, the way a page without React makes it. It
// is downloaded and drawn shortly before it scrolls into view. Without WebGL2
// there is a drawing in its place.
import { useEffect, useRef, useState } from 'react'
import { themeOf } from './look'
import { SERIES, follow, history, watch } from './market'
import type {
  ChartEngine,
  FastFinancialChartProps,
} from '@pairlens/fast-financial-charts'
import type { ReactNode } from 'react'
import type { Look } from './look'

export type ChartOptions = Partial<Omit<FastFinancialChartProps, 'series'>>

/** Below this a chart shows fewer bars, and a finger scrolls the page. */
export const isSmall = () => window.innerWidth < 861

/** The canvases the engine draws on, back to front. */
function layers(host: HTMLElement) {
  const box = document.createElement('div')
  box.style.cssText =
    'position:relative;width:100%;height:100%;overflow:hidden;user-select:none'
  const add = (z: number, tag: 'canvas' | 'div' = 'canvas', to = box) => {
    const element = document.createElement(tag)
    element.style.cssText = `position:absolute;z-index:${z}`
    to.append(element)
    return element
  }
  const canvas = (z: number, to = box) =>
    add(z, 'canvas', to) as HTMLCanvasElement
  const panes = add(15, 'div') as HTMLDivElement
  panes.style.inset = 'auto 0 0'
  panes.style.overflow = 'hidden'
  const elements = {
    container: box,
    gridCanvas: canvas(5),
    mainCanvas: canvas(10),
    overlayCanvas: canvas(20),
    uiCanvas: canvas(30),
    indicatorContainer: panes,
    indicatorCanvas: canvas(0, panes),
    indicatorUiCanvas: canvas(1, panes),
  }
  // These two only show something. The pointer belongs to the layers that listen.
  elements.gridCanvas.style.pointerEvents = 'none'
  elements.overlayCanvas.style.pointerEvents = 'none'
  // For a chart that paints its own candles over them.
  elements.mainCanvas.dataset.candles = ''
  host.append(box)
  return elements
}

/** Draws a chart in `host`. Throws in a browser without WebGL2. */
export async function draw(
  host: HTMLElement,
  props: FastFinancialChartProps,
): Promise<{ engine: ChartEngine; dispose: () => void }> {
  const library = await import('@pairlens/fast-financial-charts')
  const elements = layers(host)
  try {
    const engine = new library.ChartEngine({ elements, props })
    return {
      engine,
      dispose: () => {
        engine.dispose()
        elements.container.remove()
      },
    }
  } catch (reason) {
    elements.container.remove()
    throw reason
  }
}

export interface LiveChartProps {
  /** What it shows, for people who cannot see it. */
  label: string
  look: Look
  /** Read once, when the chart is made. A new `key` makes a new chart. */
  options?: ChartOptions
  /** Moves with the market of the page. */
  live?: boolean
  /** Runs on the finished chart, and may return what to stop with it. */
  onReady?: (engine: ChartEngine) => void | (() => void)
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
        const chart = await draw(element, {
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
        if (gone) return chart.dispose()
        stops.push(chart.dispose)
        if (moves)
          stops.push(
            follow((tick) => {
              // It may show another market by now, and a trade in one it does
              // not show would add that to it.
              if (chart.engine.seriesOrder().includes(tick.seriesId))
                chart.engine.applyTick(tick)
            }),
          )
        const stop = latest.current.onReady?.(chart.engine)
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
      // The engine goes last, after everything that talks to it.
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
