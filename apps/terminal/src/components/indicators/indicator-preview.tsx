// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The open script drawn on real candles, the way a chart will draw it. Before
 * the first run it is the candles alone, and the same chart gets the lines:
 * a run draws them across it from left to right.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { FastFinancialChart } from '@pairlens/fast-financial-charts-react'

import type {
  Chart,
  ChartBar,
  IndicatorValuePoint,
  Timeframe,
} from '@pairlens/fast-financial-charts/types'
import type { CustomIndicatorMeta } from '@pairlens/shared/plugin-types'
import type { RefObject } from 'react'
import type { BacktestSignals } from '@/lib/indicators/backtest'
import type { IndicatorFile } from '@/stores/indicator-scripts-store'
import type { RunTarget } from './use-script-run'
import { createCustomIndicatorPresenter } from '@/lib/indicators/custom-indicator-presenter'
import { CHART_LOCALIZATION, CHART_PRICE_SCALE } from '@/lib/chart-scale'
import { coverWithCopy } from '@/lib/motion/draw-across'
import { usePairlensChartTheme } from '@/hooks/use-chart-theme'

/** One preview indicator at a time: a stable type keeps new runs cheap. */
const PREVIEW_INDICATOR_TYPE = 'custom:preview' as const
const PREVIEW_ID = 'preview'

export type PreviewRun = {
  scriptId: string
  /** The code that drew it. */
  files: ReadonlyArray<IndicatorFile>
  /** What it was run on. */
  target: RunTarget
  /** The input values it was run with. */
  paramsKey: string
  bars: Array<ChartBar>
  points: Array<IndicatorValuePoint>
  /** What a strategy wants to hold, or null when it says nothing. */
  signals: BacktestSignals | null
  meta: CustomIndicatorMeta
  timeframe: Timeframe
  /** Color palettes the script's per-bar `plot(color=...)` folded into. */
  palettes: Record<string, Array<string>>
  /** Wall-clock ms the Python compute took. */
  durationMs: number
  /** Bumped per run so identical outputs still refresh the chart. */
  nonce: number
  /** Which run it is. A number that moved does not make it another one. */
  round: number
}

/** What there is to draw: candles, and what a script made of them. */
export type Picture = {
  bars: Array<ChartBar>
  timeframe: Timeframe
  run: PreviewRun | null
}

export function IndicatorPreview({
  picture,
  areaRef,
  onHoverTsChange,
}: {
  picture: Picture
  /** What a new run is drawn across: the chart and whatever comes with it. */
  areaRef: RefObject<HTMLElement | null>
  /** Bar under the crosshair, or null when there is none. */
  onHoverTsChange?: (ts: number | null) => void
}) {
  // A region of a card, so the plot takes the card's surface.
  const theme = usePairlensChartTheme('card')
  const boxRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<Chart | null>(null)
  const [readyTick, setReadyTick] = useState(0)

  // The chart is one step behind, so the old picture can be kept to draw the
  // new one across it.
  const [shown, setShown] = useState(picture)
  const uncover = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    if (picture.run === shown.run && picture.bars === shown.bars) return
    const chart = chartRef.current
    const box = boxRef.current
    const area = areaRef.current
    if (chart && box && area && picture.run?.round !== shown.run?.round) {
      chart.redraw()
      uncover.current = coverWithCopy(box, area)
    }
    setShown(picture)
  }, [picture, shown, areaRef])

  const { run, bars, timeframe } = shown

  // The engine's compute reads the latest run through a ref, so new values do
  // not need a new definition.
  const runRef = useRef(run)
  runRef.current = run
  const drawn = useRef(-1)

  const series = useMemo(
    () => [{ id: 'preview', label: 'Preview', bars }],
    [bars],
  )
  const meta = run?.meta
  const palettesKey = JSON.stringify(run?.palettes)

  const handleReady = useCallback((ref: Chart) => {
    chartRef.current = ref
    setReadyTick((n) => n + 1)
  }, [])

  // What it looks like changed: a new definition, and a new instance of it.
  useEffect(() => {
    const ref = chartRef.current
    const now = runRef.current
    if (!ref || readyTick === 0 || !now) return
    drawn.current = now.nonce
    ref.unregisterIndicatorDefinition(PREVIEW_INDICATOR_TYPE)
    ref.registerIndicatorDefinition({
      type: PREVIEW_INDICATOR_TYPE,
      pane: now.meta.pane,
      compute: () => Promise.resolve(runRef.current?.points ?? []),
      presenter: createCustomIndicatorPresenter({
        series: now.meta.series,
        hlines: now.meta.hlines,
        markers: now.meta.markers,
        fills: now.meta.fills,
        palettes: now.palettes,
      }),
    })
    ref.executeCommand({ type: 'removeAllIndicators' })
    ref.executeCommand({
      type: 'addIndicator',
      payload: {
        id: PREVIEW_ID,
        type: PREVIEW_INDICATOR_TYPE,
        seriesId: 'preview',
        pane: now.meta.pane,
      },
    })
  }, [readyTick, meta, bars, palettesKey])

  // Only the values changed: the lines move to them without blinking.
  const nonce = run?.nonce
  useEffect(() => {
    const ref = chartRef.current
    if (!ref || readyTick === 0 || nonce === undefined) return
    if (drawn.current === nonce) return
    drawn.current = nonce
    ref.executeCommand({
      type: 'updateIndicator',
      payload: { id: PREVIEW_ID, params: { nonce } },
    })
  }, [readyTick, nonce])

  // After the two above, so what is uncovered is the new picture.
  useEffect(() => {
    uncover.current?.()
    uncover.current = null
  }, [shown])

  return (
    <div ref={boxRef} className="h-full w-full">
      <FastFinancialChart
        series={series}
        timeframe={timeframe}
        theme={theme}
        priceScale={CHART_PRICE_SCALE}
        localization={CHART_LOCALIZATION}
        className="h-full w-full"
        onReady={handleReady}
        onCrosshairMove={(params) => onHoverTsChange?.(params.time)}
      />
    </div>
  )
}
