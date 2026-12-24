// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The strip of chart above a ticket that has a price of its own.
 *
 * The chart is not redrawn for it. It is as tall as it always is and walks up
 * or down behind the strip, until the last price is in the middle. When the
 * market runs out of the strip the chart follows it.
 */
import { useLayoutEffect, useState } from 'react'

import { CHART_TIME_AXIS_HEIGHT } from '../lib/mobile-geometry'
import { WHOLE_PLOT, stripShift } from './limit-line-geometry'
import type { RefObject } from 'react'
import type { FastFinancialChartRef } from '@pairlens/fast-financial-charts/types'
import type { ChartStrip } from './limit-line-geometry'

/** How often it looks whether the price is still in view. */
const LOOK_MS = 1500
/** Closer than this to an edge and the chart moves along. */
const EDGE = 20

/** The part of the plot prices are drawn on: no time axis, no strips below. */
export function priceHeight(plot: HTMLElement): number {
  const below =
    plot.querySelector<HTMLElement>('[data-chart-panes]')?.offsetHeight ?? 0
  return Math.max(0, plot.offsetHeight - below - CHART_TIME_AXIS_HEIGHT)
}

export function useChartStrip({
  on,
  plotRef,
  chartRef,
  priceRef,
  marketKey,
}: {
  on: boolean
  plotRef: RefObject<HTMLElement | null>
  chartRef: RefObject<FastFinancialChartRef | null>
  priceRef: RefObject<number | null>
  /** Another market or timeframe is another chart. */
  marketKey: string
}): { shift: number; strip: ChartStrip } {
  const [place, setPlace] = useState({ shift: 0, strip: WHOLE_PLOT })

  useLayoutEffect(() => {
    if (!on) return
    let shift: number | null = null
    const look = () => {
      const plot = plotRef.current
      const stage = plot?.closest('.pl-mobile-root')
      const zone = stage?.querySelector<HTMLElement>('.pl-chart-zone')
      const hero = stage?.querySelector<HTMLElement>('.pl-hero')
      const desk = stage?.querySelector<HTMLElement>('.pl-desk')
      if (!plot || !zone || !hero || !desk) return
      // Offsets and not rects: they say where a thing rests, not where it is.
      const from = hero.offsetTop + hero.offsetHeight
      const to = desk.offsetTop
      const top = zone.offsetTop + plot.offsetTop
      const price = priceRef.current
      const y =
        price == null
          ? null
          : (chartRef.current?.priceToCoordinate(price) ?? null)
      if (shift !== null && y !== null) {
        const at = top + shift + y
        if (at > from + EDGE && at < to - EDGE) return
      }
      const next = stripShift(y, top, priceHeight(plot), from, to)
      if (next === shift) return
      shift = next
      const start = from - top - next
      setPlace({
        shift: next,
        strip: { top: start, bottom: start + to - from },
      })
    }
    look()
    const timer = setInterval(look, LOOK_MS)
    return () => clearInterval(timer)
  }, [on, plotRef, chartRef, priceRef, marketKey])

  return on ? place : { shift: 0, strip: WHOLE_PLOT }
}
