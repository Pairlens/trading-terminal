// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Reading one bar: what a held finger draws.
 *
 * The bar under the finger lights up from top to bottom, and its close stands
 * where the live price stood, at the same size, with the rest of the bar under
 * it. One price on the screen at a time, or the number at the top and the
 * number under the finger argue.
 *
 * It paints from a body portal, over the chart and over the price and the
 * timeframes, which are not of this bar.
 *
 * Per-tick discipline: this subscribes to no stream context. The finger comes
 * from the gesture hook's own store, the bars are read imperatively off the
 * chart, and a live tick only re-renders this layer when the finger is
 * actually parked on the bar that is still forming, throttled, because a
 * streaming market emits a data change several times a second.
 */
import {
  memo,
  useEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
} from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { CHART_TIME_AXIS_HEIGHT } from '../lib/mobile-geometry'
import { useMobileFocus } from '../mobile-focus-context'
import { priceEms } from '../lib/price-width'
import { PRESS } from '../primitives/press'
import { clampToPlot } from './drawing-placement'
import {
  barMove,
  findBarByTs,
  formatVolume,
  inspectPoint,
  showsClock,
  withinBars,
} from './chart-inspect'
import { FingerMarks, useFrameRect } from './finger-marks'
import type { InspectStore } from './use-chart-inspect'
import type { PlacementFrame } from './drawing-placement'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type { CSSProperties, RefObject } from 'react'
import { useChartConfig } from '@/lib/chart-terminal-context'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import {
  formatChartPrice,
  formatPredictionChartPrice,
} from '@/lib/format-price'
import { shortMoment } from '@/lib/format-time'

export type ChartInspectorProps = {
  /** The chart's own box — measured, not assumed, so the tags map 1:1. */
  frameRef: RefObject<HTMLDivElement | null>
  /** The price gutter, in px. Mirrors the theme `MobileChart` hands the engine. */
  priceAxisWidth: number
  store: InspectStore
  onDismiss: () => void
}

/**
 * Smallest gap between two refreshes of a bar that is still forming.
 *
 * A liquid market emits a data change on every trade. The legend is reading a
 * bar, not a tape: four updates a second is past the eye's ability to tell one
 * number from the next, and it is 1/20th of the renders the raw event stream
 * would ask for.
 */
const LIVE_REFRESH_MS = 250

export const ChartInspector = memo(function ChartInspector({
  frameRef,
  priceAxisWidth,
  store,
  onDismiss,
}: ChartInspectorProps) {
  const { t, i18n } = useTranslation()
  const { chartRef, chartTimeframe, crosshairMode } = useChartConfig()
  const { focusedPair, focusedVenue } = useMobileFocus()
  // Low-churn reads only (focus + the directory pin), as in `MobileChart`.
  const prediction = useIsPredictionPair(focusedPair, focusedVenue)

  const touch = useSyncExternalStore(store.subscribe, store.read, store.read)
  const rect = useFrameRect(frameRef)
  const [, refresh] = useReducer((n: number) => n + 1, 0)

  /**
   * The bars, re-read only when the chart says they moved.
   *
   * `chart.data()` hands back a CLONE of the whole buffer — 500 objects. A
   * scrub is a stream of pointer moves, so cloning per move would allocate
   * tens of thousands of objects a second to answer a question about one bar.
   * The cache is invalidated by the subscription below and refilled during the
   * next render, which is a pure fold: same input, same array.
   */
  const bars = useRef<{ value: ReadonlyArray<ChartBar>; stale: boolean }>({
    value: [],
    stale: true,
  })
  /** Is the crosshair parked on the bar that is still forming? */
  const onLiveBar = useRef(false)
  const lastLiveRefresh = useRef(0)

  // The chart gives its panning up for as long as this is on (mobile.css).
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('pl-chart-inspecting')
    return () => root.classList.remove('pl-chart-inspecting')
  }, [])

  // ── Follow the data ──
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    return chart.subscribe((event) => {
      if (
        event.type === 'visibleTimeRangeChange' ||
        event.type === 'sizeChange'
      ) {
        // Bars arrived or the viewport shifted: the crosshair holds its pixel
        // and the bar under it changes, so both the cache and the paint go.
        bars.current.stale = true
        refresh()
        return
      }
      if (event.type !== 'stateChange' || event.payload.reason !== 'data') {
        return
      }
      bars.current.stale = true
      // Every other bar in the buffer is history and cannot have changed, so a
      // tick is only worth a render when the crosshair is sitting on the one
      // bar that is still being written.
      if (!onLiveBar.current) return
      const now = performance.now()
      if (now - lastLiveRefresh.current < LIVE_REFRESH_MS) return
      lastLiveRefresh.current = now
      refresh()
    })
  }, [chartRef])

  // ── The crosshair's own paint ──
  if (!rect || !touch || typeof document === 'undefined') return null

  const chart = chartRef.current
  const frame: PlacementFrame = {
    width: rect.width,
    height: rect.height,
    priceAxisWidth,
    timeAxisHeight: CHART_TIME_AXIS_HEIGHT,
  }
  const plotWidth = Math.max(0, frame.width - frame.priceAxisWidth)
  const plotHeight = Math.max(0, frame.height - frame.timeAxisHeight)

  if (bars.current.stale) {
    bars.current = { value: chart?.data() ?? [], stale: false }
  }
  const series = bars.current.value

  // `coordinateToTime` already snaps an x onto a bar, which is what makes the
  // vertical hairline land on a candle rather than between two.
  const anchored = clampToPlot(touch, frame)
  const pointed = chart?.coordinateToTime(anchored.x) ?? null
  const ts = pointed == null ? null : withinBars(series, pointed)
  const bar = ts == null ? null : findBarByTs(series, ts)
  onLiveBar.current = bar != null && series[series.length - 1]?.ts === bar.ts

  // Magnet is the shipped default and the same chip that drives drawing snap:
  // the hairline rides the closes instead of floating over them. `hidden` is
  // deliberately not honoured here — it names the ENGINE's hover crosshair,
  // and this one only exists because a finger asked for it (the placement
  // reticle ignores it for the same reason).
  const snapY =
    crosshairMode === 'magnet' && bar
      ? (chart?.priceToCoordinate(bar.close) ?? null)
      : null
  const cursor = inspectPoint(touch, frame, snapY)
  const barX = (ts == null ? null : chart?.timeToCoordinate(ts)) ?? cursor.x
  const price = chart?.coordinateToPrice(cursor.y) ?? null
  const formatValue = prediction ? formatPredictionChartPrice : formatChartPrice
  const move = bar ? barMove(bar) : null
  const stamp = (at: number) =>
    showsClock(chartTimeframe)
      ? shortMoment(at, i18n.language)
      : new Intl.DateTimeFormat(i18n.language, {
          day: 'numeric',
          month: 'short',
        }).format(at)
  // The two bars beside it say how wide this one is.
  const at = bar ? series.indexOf(bar) : -1
  const beside = series.at(at > 0 ? at - 1 : 1)
  const besideX = beside ? chart?.timeToCoordinate(beside.ts) : null
  const barWidth = Math.max(
    3,
    besideX == null ? 0 : Math.abs(barX - besideX) - 1,
  )
  const close = bar ? formatValue(bar.close) : null

  return createPortal(
    <div aria-label={t('mobile.chart.inspect.label')} role="group">
      <div
        className="pointer-events-none fixed z-[36] overflow-hidden"
        style={{
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        }}
      >
        <span
          aria-hidden
          className="absolute top-0 bg-foreground/20"
          style={{
            height: plotHeight,
            width: barWidth,
            left: barX - barWidth / 2,
          }}
        />
        <FingerMarks
          plotHeight={plotHeight}
          plotWidth={plotWidth}
          price={price === null ? null : formatValue(price)}
          priceAxisWidth={priceAxisWidth}
          time={ts === null ? null : stamp(ts)}
          x={barX}
          y={cursor.y}
        />
      </div>

      {bar && close ? (
        <div
          className="pl-hero flex flex-col bg-background"
          data-size="big"
          style={{
            position: 'fixed',
            zIndex: 36,
            height: 'calc(var(--pl-hero-h) + var(--pl-times-h))',
          }}
        >
          <p
            className="pl-price shrink-0"
            style={{ '--pl-ems': priceEms(close) } as CSSProperties}
          >
            <span className="sr-only">
              {t('mobile.chart.inspect.closePrice')}{' '}
            </span>
            {close}
          </p>
          <dl className="mt-2.5 grid grid-cols-4 gap-2">
            <Field
              label={t('mobile.chart.inspect.open')}
              value={formatValue(bar.open)}
            />
            <Field
              label={t('mobile.chart.inspect.high')}
              value={formatValue(bar.high)}
            />
            <Field
              label={t('mobile.chart.inspect.low')}
              value={formatValue(bar.low)}
            />
            <Field
              label={t('mobile.chart.inspect.vol')}
              value={formatVolume(bar.volume)}
            />
          </dl>
          <p className="mt-auto mb-1 flex h-9 items-center gap-2 text-[13.5px] text-muted-foreground">
            {move ? (
              <b
                className={cn(
                  'font-display text-[17px] leading-none font-semibold tracking-[-0.02em] tabular-nums',
                  move.up ? 'text-up' : 'text-down',
                )}
              >
                {`${move.percent >= 0 ? '+' : ''}${move.percent.toFixed(2)}%`}
              </b>
            ) : null}
            <span className="min-w-0 truncate">
              {t('mobile.chart.inspect.inBar', { when: stamp(bar.ts) })}
            </span>
            <button
              aria-label={t('mobile.chart.inspect.close')}
              className="pl-press pl-hit-44 ml-auto flex size-9 shrink-0 items-center justify-center rounded-chip bg-well text-foreground"
              onClick={onDismiss}
              type="button"
              {...PRESS}
            >
              <X className="size-[18px]" />
            </button>
          </p>
        </div>
      ) : null}
    </div>,
    document.body,
  )
})

/** Four of these share the width of the phone: long prices get smaller. */
function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] leading-none text-muted-foreground">
        {label}
      </dt>
      <dd
        className="mt-1.5 truncate font-mono leading-none tabular-nums"
        style={{ fontSize: `min(14.5px, ${21.5 / (value.length * 0.61)}vw)` }}
      >
        {value}
      </dd>
    </div>
  )
}
