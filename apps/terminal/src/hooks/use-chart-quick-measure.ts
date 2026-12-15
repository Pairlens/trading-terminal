// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Shift+drag quick measure on the desktop chart (issue #15).
 *
 * The gesture is intercepted BEFORE the chart engine sees it: a capture-phase
 * `pointerdown` on the chart's wrapper stops a Shift+left press from reaching
 * the engine's canvas, so the engine never starts a pan, a drawing drag or a
 * selection. Moves are still allowed through, which keeps the crosshair and
 * the HUD live under the pointer. The release is swallowed at the window so
 * the engine's double-click detector cannot read two quick measures as a
 * double-click (which would scroll the chart to the latest bar).
 *
 * The paint goes through a series primitive (see `lib/chart-quick-measure.ts`
 * for why it is not a drawing). The renderer reads the live gesture from a
 * ref, and every pointer move re-registers the primitive under the same id,
 * which is the engine's upsert and also marks its overlay for a redraw. The
 * engine coalesces that into one frame.
 *
 * Only while no drawing tool is armed: with a tool in hand, a press means
 * "draw", and Shift stays free for whatever a tool may want it for later.
 */

import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { TIMEFRAME_TO_MS } from '@pairlens/shared/timeframe'
import type { RefObject } from 'react'
import type {
  FastFinancialChartRef,
  PrimitivePaneRenderContext,
  Timeframe,
} from '@pairlens/fast-financial-charts/types'
import type { QuickMeasurePoint } from '@/lib/chart-quick-measure'

import { track } from '@/lib/analytics-events'
import {
  computeQuickMeasureStats,
  formatQuickMeasureDelta,
  formatQuickMeasureDuration,
  formatQuickMeasurePercent,
  paintQuickMeasure,
} from '@/lib/chart-quick-measure'

export const QUICK_MEASURE_PRIMITIVE_ID = 'pairlens:quick-measure'

/** Below this much pointer travel a press is a Shift+click, not a measure. */
const MIN_TRAVEL_PX = 4

type UseChartQuickMeasureOptions = {
  containerRef: RefObject<HTMLElement | null>
  chartRef: RefObject<FastFinancialChartRef | null>
  /** False while a drawing tool is armed. */
  enabled: boolean
  /** Crosshair magnet on: both ends snap to the nearest OHLC value. */
  magnet: boolean
  timeframe: Timeframe
  predictionPrices: boolean
}

type Gesture = {
  canvas: HTMLCanvasElement
  seriesId: string
  /** Press position, relative to the canvas. */
  startX: number
  startY: number
  /** Latest pointer position, relative to the canvas. */
  x: number
  y: number
  /** Resolved on the first frame, when the plot size is known. */
  anchor: QuickMeasurePoint | null
  travelled: boolean
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

function snapToOhlc(
  price: number,
  bar: { open: number; high: number; low: number; close: number } | undefined,
): number {
  if (!bar) return price
  let best = price
  let bestDistance = Number.POSITIVE_INFINITY
  for (const candidate of [bar.open, bar.high, bar.low, bar.close]) {
    const distance = Math.abs(candidate - price)
    if (distance < bestDistance) {
      bestDistance = distance
      best = candidate
    }
  }
  return best
}

export function useChartQuickMeasure({
  containerRef,
  chartRef,
  enabled,
  magnet,
  timeframe,
  predictionPrices,
}: UseChartQuickMeasureOptions): void {
  const { t, i18n } = useTranslation()

  // Everything the listeners and the renderer read lives in one ref, so the
  // listeners are attached once per mount and never re-bound on a re-render.
  const optionsRef = useRef({
    enabled,
    magnet,
    timeframe,
    predictionPrices,
    t,
    locale: i18n.language,
  })
  optionsRef.current = {
    enabled,
    magnet,
    timeframe,
    predictionPrices,
    t,
    locale: i18n.language,
  }

  const gestureRef = useRef<Gesture | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const resolvePoint = (
      x: number,
      y: number,
      context: PrimitivePaneRenderContext,
    ): QuickMeasurePoint | null => {
      const chart = chartRef.current
      if (!chart) return null
      const index = context.coords.xToIndex(x)
      // `coordinateToPrice` rather than `coords.yToPrice`: on a percentage or
      // indexed scale the latter answers in display units, and the move has
      // to be measured in real prices.
      const price = chart.coordinateToPrice(y)
      if (price === null || !Number.isFinite(price)) return null
      return {
        index,
        price: optionsRef.current.magnet
          ? snapToOhlc(price, context.bars[index])
          : price,
      }
    }

    const render = (context: PrimitivePaneRenderContext): void => {
      const gesture = gestureRef.current
      const chart = chartRef.current
      if (!gesture || !chart || context.bars.length === 0) return
      const { width, height } = context

      if (!gesture.anchor) {
        // A press on an axis or in an indicator sub-pane is outside the plot
        // this measure would be drawn in. It is dropped rather than clamped
        // to the edge, which would measure from a price nobody pointed at.
        if (
          gesture.startX < 0 ||
          gesture.startX > width ||
          gesture.startY < 0 ||
          gesture.startY > height
        ) {
          // Deferred: the engine is iterating its primitive list right now.
          queueMicrotask(() => finish(false))
          return
        }
        gesture.anchor = resolvePoint(gesture.startX, gesture.startY, context)
        if (!gesture.anchor) return
      }

      const end = resolvePoint(
        clamp(gesture.x, 0, width),
        clamp(gesture.y, 0, height),
        context,
      )
      if (!end) return

      const anchor = gesture.anchor
      const y1 = chart.priceToCoordinate(anchor.price)
      const y2 = chart.priceToCoordinate(end.price)
      if (y1 === null || y2 === null) return

      const options = optionsRef.current
      const stats = computeQuickMeasureStats(
        anchor,
        end,
        context.bars,
        TIMEFRAME_TO_MS[options.timeframe],
      )
      const delta = formatQuickMeasureDelta(
        stats.priceDelta,
        anchor.price,
        options.predictionPrices,
      )
      const percent = formatQuickMeasurePercent(stats.percentChange)
      const barsLabel = options.t('chart.quickMeasure.bars', {
        count: stats.bars,
      })
      const duration = formatQuickMeasureDuration(
        stats.durationMs,
        options.locale,
      )

      paintQuickMeasure(
        context.ctx,
        {
          x1: context.coords.indexToX(anchor.index),
          y1,
          x2: context.coords.indexToX(end.index),
          y2,
          width,
          height,
          rising: stats.priceDelta >= 0,
          lines: [
            percent ? `${delta} (${percent})` : delta,
            `${barsLabel} · ${duration}`,
          ],
        },
        {
          up: context.theme.upCandle,
          down: context.theme.downCandle,
          labelBackground: context.theme.hudBg,
          labelText: context.theme.hudText,
          fontFamily: context.theme.fontFamilyMono,
        },
      )
    }

    const invalidate = (): void => {
      const gesture = gestureRef.current
      if (!gesture) return
      chartRef.current?.addPrimitive({
        id: QUICK_MEASURE_PRIMITIVE_ID,
        seriesId: gesture.seriesId,
        zOrder: 'topmost',
        paneRenderer: render,
      })
    }

    const onPointerMove = (event: PointerEvent): void => {
      const gesture = gestureRef.current
      if (!gesture) return
      // The button came up somewhere this window never heard about (released
      // over another app, say). The next move is the first chance to notice.
      if ((event.buttons & 1) === 0) {
        finish(true)
        return
      }
      const rect = gesture.canvas.getBoundingClientRect()
      gesture.x = event.clientX - rect.left
      gesture.y = event.clientY - rect.top
      if (
        !gesture.travelled &&
        Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY) >=
          MIN_TRAVEL_PX
      ) {
        gesture.travelled = true
      }
      invalidate()
    }

    const onPointerUp = (event: PointerEvent): void => {
      if (!gestureRef.current || event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      finish(true)
    }

    const onPointerCancel = (): void => finish(false)
    const onBlur = (): void => finish(false)

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !gestureRef.current) return
      event.preventDefault()
      event.stopPropagation()
      finish(false)
    }

    // Shift+press is the browser's "extend the selection to here".
    const onSelectStart = (event: Event): void => event.preventDefault()

    const detach = (): void => {
      window.removeEventListener('pointermove', onPointerMove, true)
      window.removeEventListener('pointerup', onPointerUp, true)
      window.removeEventListener('pointercancel', onPointerCancel, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('selectstart', onSelectStart, true)
    }

    function finish(completed: boolean): void {
      const gesture = gestureRef.current
      if (!gesture) return
      gestureRef.current = null
      detach()
      chartRef.current?.removePrimitive(QUICK_MEASURE_PRIMITIVE_ID)
      if (completed && gesture.anchor && gesture.travelled) {
        track('chart_quick_measure_used')
      }
    }

    const onPointerDown = (event: PointerEvent): void => {
      if (
        !event.shiftKey ||
        event.button !== 0 ||
        event.pointerType === 'touch' ||
        !optionsRef.current.enabled ||
        gestureRef.current
      ) {
        return
      }
      // Only a press that lands on the chart itself. The HUD, the indicator
      // chips and the top bar are DOM over the canvas and keep their clicks.
      const canvas = event.target
      if (!(canvas instanceof HTMLCanvasElement)) return
      const chart = chartRef.current
      const seriesId = chart?.seriesOrder()[0]
      if (!chart || !seriesId) return

      event.preventDefault()
      event.stopPropagation()

      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      gestureRef.current = {
        canvas,
        seriesId,
        startX: x,
        startY: y,
        x,
        y,
        anchor: null,
        travelled: false,
      }

      window.addEventListener('pointermove', onPointerMove, true)
      window.addEventListener('pointerup', onPointerUp, true)
      window.addEventListener('pointercancel', onPointerCancel, true)
      window.addEventListener('keydown', onKeyDown, true)
      window.addEventListener('blur', onBlur)
      document.addEventListener('selectstart', onSelectStart, true)
      invalidate()
    }

    container.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      container.removeEventListener('pointerdown', onPointerDown, true)
      finish(false)
    }
  }, [containerRef, chartRef])
}
