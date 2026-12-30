// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The chart floor.
 *
 * It renders `FastFinancialChart` directly rather than reusing
 * `TerminalChart`. `TerminalChart` hardcodes the HUD, the indicators top bar,
 * the watermark, a 200-bar default viewport, `rightOffset: 20` and desktop
 * interaction flags — mobile wants the opposite of every one of those, and
 * adding seven props to a desktop component so it can disable itself is
 * exactly the restructuring the house rules forbid. What IS shared is the
 * theme hook, the price formatter, and — mandatorily — the memoization
 * discipline: every object prop gets its own `useMemo`, and the component is
 * `memo`. A new inline object literal in these props is a bug.
 *
 * The chart NEVER unmounts for the life of a mobile session. Panels layer over
 * it; the co-pilot draws on it while its own sheet covers two thirds of it.
 */
import {
  Suspense,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { FastFinancialChart } from '@pairlens/fast-financial-charts-react'

import { CHART_TIME_AXIS_HEIGHT } from '../lib/mobile-geometry'
import { useMobileFocus } from '../mobile-focus-context'
import { axisRoom } from '../lib/axis-room'
import { InspectHint, useInspectHint } from './inspect-hint'
import { ChartInspector } from './chart-inspector'
import { useChartInspect } from './use-chart-inspect'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { useChartEvents } from '@/components/terminal/indicators/chart-readings'
import { IndicatorNames } from '@/components/terminal/indicators/indicator-names'
import { LineTags } from '@/components/terminal/compare/line-tags'
import { useDrawingMarks } from '@/components/terminal/drawings/use-line-bell'
import { useChartText } from '@/hooks/use-chart-text'
import { usePairlensChartTheme } from '@/hooks/use-chart-theme'
import { axisText } from '@/lib/compare/axis-text'
import { COMPARED_PALETTE } from '@/lib/compare/line-colors'
import { drawingWords } from '@/lib/drawings/words'
import { lazyChunk } from '@/lib/lazy-chunk'
import { track } from '@/lib/analytics-events'

/** Nobody needs it to look at a chart. The idle warm-up fetches it. */
const DrawingDesk = lazyChunk(() => import('./drawing-desk'))

export type MobileChartProps = {
  /**
   * The chart is what is being looked at. It changes nothing about its size:
   * a sheet opening may not make the engine lay out again. It only decides
   * whether a finger reads and draws, or whether the chart is a way back.
   */
  focus: boolean
  /** An event contract: prices are cents. */
  isPrediction: boolean
  /** The indicator whose settings are open. */
  setupId: string | null
  onSetup: (id: string | null) => void
}

/** The design's Chart screen shows ~80 bars. */
const DEFAULT_BARS = 80

export const MobileChart = memo(function MobileChart({
  focus,
  isPrediction,
  setupId,
  onSetup,
}: MobileChartProps) {
  const {
    chartRef,
    chartSeries,
    chartTimeframe,
    chartType,
    compareScaleMode,
    crosshairMode,
    priceScaleMode,
    invertedScale,
    activeTool,
    drawingToolMode,
    drawingStyleDefaults,
    axisReading,
  } = useChartConfig()
  const {
    handleActiveToolChange,
    handleChartReady,
    handleChartViewportChange,
    handleDrawingsChange,
  } = useChartActions()

  const baseTheme = usePairlensChartTheme('background')
  const events = useChartEvents()
  const frameRef = useRef<HTMLDivElement | null>(null)

  // Focus, not a stream: the pair and the venue change on navigation, which
  // already repaints this component. Nothing here ticks.
  const { focusedPair, focusedVenue } = useMobileFocus()
  const formatPrice = useChartText(isPrediction).value
  const comparing = chartSeries.length > 1
  const inPercent = comparing || axisReading === 'percent'
  const { t, i18n } = useTranslation()
  const drawingMarks = useDrawingMarks()

  // Somebody has a tool in hand, or a drawing selected.
  const [hasSelected, setHasSelected] = useState(false)
  const isDrawing = activeTool !== null || hasSelected
  const [hasDrawn, setHasDrawn] = useState(false)
  if (isDrawing && !hasDrawn) setHasDrawn(true)
  useEffect(
    () =>
      events.subscribe((event) => {
        if (event.type !== 'selectionChange') return
        setHasSelected(event.payload.drawingId !== null)
      }),
    [events],
  )
  // The highest bar has the longest label. A number, so the theme below only
  // changes when a digit is won or lost.
  const priceAxisWidth = useMemo(() => {
    let top = 0
    for (const bar of chartSeries[0]?.bars ?? [])
      if (bar.high > top) top = bar.high
    const room = axisRoom(formatPrice(top))
    // A cheap pair's price is shorter than how far it can have moved.
    return Math.max(room, axisRoom(inPercent ? '+100.00%' : ''))
  }, [chartSeries, inPercent, formatPrice])

  // `timeAxisHeight` is the engine's own default, pinned rather than inherited:
  // the limit-line overlay subtracts it to find the bottom of the plot box, and
  // an invariant two modules depend on should be written down in one of them.
  // `priceAxisWidth` is the same contract on the other axis — the crosshair
  // placement layer clamps the reticle out of the gutter with it.
  const theme = useMemo(
    () => ({
      ...baseTheme,
      ...(comparing ? COMPARED_PALETTE : {}),
      fontSizeAxis: 10,
      layout: {
        ...baseTheme.layout,
        // `IndicatorNames` says them, with their values.
        indicatorTitles: false,
        timeAxisHeight: CHART_TIME_AXIS_HEIGHT,
        priceAxisWidth,
      },
    }),
    [baseTheme, comparing, priceAxisWidth],
  )

  const crosshairConfig = useMemo(
    () => ({ mode: crosshairMode }),
    [crosshairMode],
  )

  const priceScale = useMemo(
    () => ({ inverted: invertedScale }),
    [invertedScale],
  )

  const timeScale = useMemo(
    () => ({
      rightOffset: 6,
      fixLeftEdge: true,
      shiftVisibleRangeOnNewBar: true,
    }),
    [],
  )

  // Constant, like the box it draws into: re-aiming the viewport at a smaller
  // bar count when a panel docks would zoom the series the user was reading.
  const defaultViewport = useMemo(
    () => ({ type: 'last-bars' as const, bars: DEFAULT_BARS }),
    [],
  )

  /**
   * Press and hold to read a bar.
   *
   * Only while the chart is what is being looked at, and off while somebody
   * draws: the finger belongs to the tool, or to the drawing it moves, and two
   * crosshairs on one chart is one too many. Nothing here is mounted unless
   * the hold succeeds, so the cost of the feature on a chart nobody touches is
   * four pointer listeners.
   */
  const hint = useInspectHint()
  const inspectable = focus && !isDrawing
  const retireHint = hint.retire
  const onArm = useCallback(() => {
    // From the gesture, never from the state change (see lib/haptics).
    track('mobile_chart_inspected', { timeframe: chartTimeframe })
    retireHint()
  }, [chartTimeframe, retireHint])
  const inspect = useChartInspect({
    enabled: inspectable,
    frameRef,
    onArm,
    resetKey: `${focusedVenue}:${focusedPair}:${chartTimeframe}`,
  })

  const localization = useMemo(
    () => ({
      priceFormatter: axisText({
        comparing,
        compareMode: compareScaleMode,
        priceScaleMode,
        price: formatPrice,
      }),
      drawingWords: drawingWords(t, i18n.language),
    }),
    [
      comparing,
      compareScaleMode,
      priceScaleMode,
      formatPrice,
      t,
      i18n.language,
    ],
  )

  const interaction = useMemo(
    () => ({
      // No wheel on a phone, and no keyboard to shortcut from. Kinetic scroll
      // is touch-only: enabling the mouse path costs a listener nothing here
      // ever fires.
      wheelZoom: false,
      dragPan: true,
      keyboardShortcuts: false,
      drawingSnap: crosshairMode === 'magnet',
      drawingToolMode,
      kineticScroll: { touch: true, mouse: false },
    }),
    [crosshairMode, drawingToolMode],
  )

  // `compareMode` below is not decoration. The phone adds no pairs itself, but
  // compare symbols persist per pair key and this provider is mounted without a
  // `stateScope`, so one added on the laptop is drawn here too. Left unset, the
  // engine fell back to its own `indexed` default: a prediction outcome with a
  // compare on it read `10099.5¢` up the axis on the phone while the same chart
  // read cents on the desktop, because only the desktop pane passed the prop.
  //
  // The wrapper exists so whatever paints from a body portal can measure the
  // chart's exact box.
  return (
    <div className="relative h-full w-full" ref={frameRef}>
      <FastFinancialChart
        activeTool={activeTool}
        chartType={chartType}
        className="h-full w-full"
        compareMode={compareScaleMode}
        crosshairConfig={crosshairConfig}
        defaultViewport={defaultViewport}
        drawingMarks={drawingMarks}
        drawingStyleDefaults={drawingStyleDefaults}
        interaction={interaction}
        localization={localization}
        onActiveToolChange={handleActiveToolChange}
        onDrawingsChange={handleDrawingsChange}
        onEvent={events.emit}
        onReady={handleChartReady}
        onViewportChange={handleChartViewportChange}
        priceScale={priceScale}
        priceScaleMode={priceScaleMode}
        ref={chartRef}
        renderTopBar={(topbar) => (
          <IndicatorNames
            chartRef={chartRef}
            events={events}
            formatPrice={formatPrice}
            indicators={topbar.indicators}
            onSetup={onSetup}
            setupId={setupId}
          />
        )}
        series={chartSeries}
        snapshotThrottleMs={200}
        theme={theme}
        timeframe={chartTimeframe}
        timeScale={timeScale}
      />

      <LineTags chartRef={chartRef} />

      {/* Drawing with a finger. It stays once it was needed, because it hears
          from the chart when there are words to write. */}
      {hasDrawn ? (
        <Suspense fallback={null}>
          <DrawingDesk
            events={events}
            focus={focus}
            formatPrice={formatPrice}
            frameRef={frameRef}
            priceAxisWidth={priceAxisWidth}
          />
        </Suspense>
      ) : null}

      {/* Reading with a finger. Mounted only once a hold has landed, so the
          chart carries no extra layer, no extra subscription and no extra
          paint until somebody asks a question of it.

          Statically imported, unlike the desk above: it imports nothing the
          shell does not already have. Behind `lazyChunk` it cost
          ~300ms between the hold landing and the crosshair appearing — on the
          one gesture whose entire promise is that it answers immediately. */}
      {inspect.armed ? (
        <ChartInspector
          frameRef={frameRef}
          onDismiss={inspect.dismiss}
          priceAxisWidth={priceAxisWidth}
          store={inspect.store}
        />
      ) : null}

      {inspectable &&
      hint.visible &&
      !inspect.armed &&
      (chartSeries[0]?.bars.length ?? 0) > 0 ? (
        <InspectHint />
      ) : null}
    </div>
  )
})
