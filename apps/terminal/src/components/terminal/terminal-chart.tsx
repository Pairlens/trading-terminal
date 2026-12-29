// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { memo, useCallback, useMemo, useRef } from 'react'
import { FastFinancialChart } from '@pairlens/fast-financial-charts-react'
import { ChartHud } from './chart-hud'
import { IndicatorNames } from './indicators/indicator-names'
import { LineTags } from './compare/line-tags'
import type { RefObject } from 'react'
import type { ChartEvents } from './indicators/chart-readings'

import type {
  Chart,
  ChartContextMenuPayload,
  ChartSeriesInput,
  ChartType,
  CompareMode,
  CrosshairMode,
  DrawingObject,
  DrawingStyleDefaults,
  DrawingToolMode,
  DrawingToolType,
  PriceScaleMode,
  Timeframe,
} from '@pairlens/fast-financial-charts/types'
import { PageMark } from '@/components/web-panel/page-mark'
import {
  formatChartPrice,
  formatPredictionChartPrice,
} from '@/lib/format-price'
import { axisText } from '@/lib/compare/axis-text'
import { COMPARED_PALETTE } from '@/lib/compare/line-colors'
import { isStandalone } from '@/lib/platform'
import { usePairlensChartTheme } from '@/hooks/use-chart-theme'
import { useChartQuickMeasure } from '@/hooks/use-chart-quick-measure'
import { usePairDisplayLabel } from '@/hooks/use-prediction-pair'

const noop = () => undefined
const NO_BARS: ChartSeriesInput['bars'] = []

type TerminalChartProps = {
  chartRef: RefObject<Chart | null>
  /** What happens on the chart, for whoever stands on it or beside it. */
  events: ChartEvents
  series: Array<ChartSeriesInput>
  timeframe: Timeframe
  chartType: ChartType
  crosshairMode: CrosshairMode
  priceScaleMode: PriceScaleMode
  invertedScale: boolean
  compareMode: CompareMode
  drawingToolMode: DrawingToolMode
  activeTool: DrawingToolType | null
  drawingStyleDefaults?: DrawingStyleDefaults
  pairKey: string
  market: string
  /**
   * The series is a probability, so the axis reads in cents. Passed in rather
   * than derived here: the pane above already holds the venue and the pair,
   * and this component is memoized precisely so it subscribes to nothing.
   */
  predictionPrices?: boolean
  onContextMenu: (
    payload: ChartContextMenuPayload & { clientX: number; clientY: number },
  ) => void
  /** The indicator whose settings are open, hanging from its name. */
  setupId: string | null
  onSetup: (id: string | null) => void
  onActiveToolChange?: (tool: DrawingToolType | null) => void
  onRequestTextInput?: (drawingId: string, currentText: string) => void
  onViewportChange?: (viewport: {
    startIndex: number
    endIndex: number
  }) => void
  onDrawingsChange?: (drawings: Array<DrawingObject>) => void
  /** Fires when the chart engine (re)mounts — a fresh engine has no drawings/indicators. */
  onChartReady?: () => void
}

// Memoized: the WebGL chart is the heaviest child of the chart pane, and
// parent re-renders (e.g. a new signal for the intelligence strip) shouldn't
// reach it when its own props are unchanged.
export const TerminalChart = memo(function TerminalChart({
  chartRef,
  events,
  series,
  timeframe,
  chartType,
  crosshairMode,
  priceScaleMode,
  invertedScale,
  compareMode,
  drawingToolMode,
  activeTool,
  drawingStyleDefaults,
  pairKey,
  market,
  predictionPrices = false,
  onContextMenu,
  setupId,
  onSetup,
  onActiveToolChange,
  onRequestTextInput,
  onViewportChange,
  onDrawingsChange,
  onChartReady,
}: TerminalChartProps) {
  const board = usePairlensChartTheme()
  const comparing = series.length > 1
  // The names of the indicators are drawn here, hanging where each one is, so
  // the engine keeps its own titles to itself.
  const theme = useMemo(
    () => ({
      ...board,
      ...(comparing ? COMPARED_PALETTE : {}),
      layout: { ...board.layout, indicatorTitles: false },
    }),
    [board, comparing],
  )

  // Shift+drag measures without arming the Measure tool, and leaves nothing
  // behind on release. Off while a drawing tool is in hand.
  const containerRef = useRef<HTMLDivElement>(null)
  useChartQuickMeasure({
    containerRef,
    chartRef,
    enabled: activeTool === null || activeTool === 'select',
    magnet: crosshairMode === 'magnet',
    timeframe,
    predictionPrices,
  })

  // Compute baseline config from first bar's close price
  const baselineConfig = useMemo(() => {
    const firstBar = series[0]?.bars[0]
    if (!firstBar) return undefined
    return { baseValue: firstBar.close }
  }, [series])

  const crosshairConfig = useMemo(
    () => ({ mode: crosshairMode }),
    [crosshairMode],
  )

  const priceScale = useMemo(
    () => ({ inverted: invertedScale, borderVisible: false }),
    [invertedScale],
  )

  // The display label, not the routing key: a prediction key is a hundred
  // characters of event slug and the watermark paints it at 48px across the
  // whole canvas.
  const watermarkText = usePairDisplayLabel(pairKey)
  const watermark = useMemo(
    () => ({
      text: watermarkText,
      color: '#ffffff06',
      fontSize: 48,
      fontFamily: "'Space Grotesk Variable', sans-serif",
    }),
    [watermarkText],
  )

  const timeScale = useMemo(
    () => ({
      rightOffset: 20,
      fixLeftEdge: true,
      shiftVisibleRangeOnNewBar: true,
    }),
    [],
  )

  const defaultViewport = useMemo(
    () => ({ type: 'last-bars' as const, bars: 200 }),
    [],
  )

  const localization = useMemo(
    () => ({
      priceFormatter: axisText({
        comparing,
        compareMode,
        priceScaleMode,
        price: predictionPrices ? formatPredictionChartPrice : formatChartPrice,
      }),
    }),
    [comparing, compareMode, priceScaleMode, predictionPrices],
  )

  const interaction = useMemo(
    () => ({
      wheelZoom: true,
      dragPan: true,
      keyboardShortcuts: true,
      // The toolbar's Magnet crosshair mode doubles as drawing-point snapping:
      // with magnet on, drawing anchors snap to OHLC values of the nearest bar.
      drawingSnap: crosshairMode === 'magnet',
      drawingToolMode,
      kineticScroll: { touch: true, mouse: true },
    }),
    [drawingToolMode, crosshairMode],
  )

  const handleContextMenu = useCallback(
    (
      payload: ChartContextMenuPayload & { clientX: number; clientY: number },
    ) => {
      onContextMenu(payload)
    },
    [onContextMenu],
  )

  return (
    <div
      ref={containerRef}
      className="relative min-h-0 flex-1 overflow-hidden bg-card"
    >
      <FastFinancialChart
        ref={chartRef}
        series={series}
        timeframe={timeframe}
        chartType={chartType}
        priceScaleMode={priceScaleMode}
        priceScale={priceScale}
        activeTool={activeTool}
        drawingStyleDefaults={drawingStyleDefaults}
        theme={theme}
        className="h-full w-full"
        compareMode={compareMode}
        crosshairConfig={crosshairConfig}
        baselineConfig={baselineConfig}
        watermark={watermark}
        timeScale={timeScale}
        defaultViewport={defaultViewport}
        snapshotThrottleMs={120}
        localization={localization}
        interaction={interaction}
        onDrawingsChange={onDrawingsChange ?? noop}
        onReady={onChartReady}
        onEvent={events.emit}
        onViewportChange={onViewportChange}
        onActiveToolChange={onActiveToolChange}
        onRequestTextInput={onRequestTextInput}
        onContextMenu={handleContextMenu}
        renderHud={(hud) => <ChartHud hud={hud} />}
        renderTopBar={(topbar) => (
          <IndicatorNames
            indicators={topbar.indicators}
            chartRef={chartRef}
            events={events}
            formatPrice={
              predictionPrices ? formatPredictionChartPrice : formatChartPrice
            }
            setupId={setupId}
            onSetup={onSetup}
          />
        )}
      />
      <LineTags chartRef={chartRef} />
      {/* When the post open in a Web panel was written. */}
      {isStandalone && (
        <PageMark
          chartRef={chartRef}
          events={events}
          bars={series[0]?.bars ?? NO_BARS}
          pairKey={pairKey}
          market={market}
        />
      )}
    </div>
  )
})
