// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { memo, useCallback, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { FastFinancialChart } from '@pairlens/fast-financial-charts-react'
import { ChartHud } from './chart-hud'
import { IndicatorNames } from './indicators/indicator-names'
import { LineTags } from './compare/line-tags'
import { DrawingLayer } from './drawings/drawing-layer'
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
import type { ChartContextMenuState } from '@/hooks/use-chart-terminal-state'
import type { ChartText } from '@/lib/market-cap/chart-text'
import { useDrawingMarks } from '@/components/terminal/drawings/use-line-bell'
import { PageMark } from '@/components/web-panel/page-mark'
import { axisText } from '@/lib/compare/axis-text'
import { COMPARED_PALETTE } from '@/lib/compare/line-colors'
import { drawingWords } from '@/lib/drawings/words'
import { isStandalone } from '@/lib/platform'
import { usePairlensChartTheme } from '@/hooks/use-chart-theme'
import { useChartQuickMeasure } from '@/hooks/use-chart-quick-measure'
import { usePairDisplayLabel } from '@/hooks/use-prediction-pair'

const noop = () => undefined
/**
 * The engine's own default, written down because a right click has to know
 * whether it was on the prices.
 */
const PRICE_AXIS_WIDTH = 74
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
   * How the chart writes its numbers: price, cents or market cap. Passed in
   * rather than derived here: the pane above already holds the venue and the
   * pair, and this component is memoized precisely so it subscribes to nothing.
   */
  text: ChartText
  onContextMenu: (state: ChartContextMenuState) => void
  /** The indicator whose settings are open, hanging from its name. */
  setupId: string | null
  onSetup: (id: string | null) => void
  onActiveToolChange?: (tool: DrawingToolType | null) => void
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
  text,
  onContextMenu,
  setupId,
  onSetup,
  onActiveToolChange,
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
      layout: {
        ...board.layout,
        indicatorTitles: false,
        priceAxisWidth: PRICE_AXIS_WIDTH,
      },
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
    move: text.move,
  })

  // Compute baseline config from first bar's close price
  const baselineConfig = useMemo(() => {
    const firstBar = series[0]?.bars[0]
    if (!firstBar) return undefined
    return { baseValue: firstBar.close }
  }, [series])

  const drawingMarks = useDrawingMarks()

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

  const { t, i18n } = useTranslation()
  const { language } = i18n
  const localization = useMemo(
    () => ({
      drawingWords: drawingWords(t, language),
      priceFormatter: axisText({
        comparing,
        compareMode,
        priceScaleMode,
        price: text.value,
      }),
    }),
    [comparing, compareMode, priceScaleMode, text, t, language],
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
      const width = containerRef.current?.clientWidth ?? Infinity
      onContextMenu({
        ...payload,
        onAxis: payload.x >= width - PRICE_AXIS_WIDTH,
      })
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
        drawingMarks={drawingMarks}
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
        onContextMenu={handleContextMenu}
        renderHud={(hud) => <ChartHud hud={hud} price={text.value} />}
        renderTopBar={(topbar) => (
          <IndicatorNames
            indicators={topbar.indicators}
            chartRef={chartRef}
            events={events}
            formatPrice={text.value}
            setupId={setupId}
            onSetup={onSetup}
          />
        )}
      />
      <LineTags chartRef={chartRef} />
      <DrawingLayer
        chartRef={chartRef}
        events={events}
        pairKey={pairKey}
        formatPrice={text.value}
      />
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
