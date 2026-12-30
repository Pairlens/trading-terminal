// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The floor of the phone: the price, the timeframes, the chart and its tools.
 *
 * All of it is always mounted and the chart is always the same size, so
 * opening a sheet covers it and never redraws it. Two things do change it: an
 * order with a price of its own moves the chart up behind the strip above the
 * ticket, and picking indicators gives the chart the room above that sheet,
 * because the point of picking one is to see it.
 *
 * The outer component subscribes to the candles (one of the few places on the
 * phone that may) and hands a handful of booleans to a memoized inner, so a
 * tick reaches this function and not the tree.
 */
import { Suspense, memo, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { isVenueBoundClass } from '@pairlens/shared/market-ref'
import { PriceReadout } from '../primitives/price-readout'
import {
  advanceChartSwitch,
  initialChartSwitchState,
} from '../lib/chart-switch'
import { useMobileFocus } from '../mobile-focus-context'
import {
  ChartAxisChip,
  ChartAxisPanel,
  useUnusualAxis,
} from './chart-axis-chip'
import {
  ChartCredentialsRequired,
  ChartUnavailable,
  DesktopVenueWall,
} from './chart-notices'
import { MobileChart } from './mobile-chart'
import { TimeframeRow } from './timeframe-popover'
import { useChartStrip } from './use-chart-strip'
import type { CSSProperties, ReactNode, RefObject } from 'react'
import type { MobileTab } from '../mobile-focus-context'
import type { ChartToolSheetView } from './chart-tool-sheet'
import type { ChartStrip } from './limit-line-geometry'
import type { PredictionChartView } from './prediction-view-chip'
import { afterPaint } from '@/lib/after-paint'
import { lazyChunk } from '@/lib/lazy-chunk'
import {
  useChartConfig,
  useOptionalCandleData,
} from '@/lib/chart-terminal-context'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useMarketCredentialGate } from '@/hooks/use-market-credential-gate'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { usePersistedState } from '@/hooks/use-persisted-state'

/**
 * What only an event contract needs. Behind the prediction gate below, so a
 * chart of BTC-USDT downloads none of it.
 */
const PredictionLine = lazyChunk(() => import('./prediction-event-strip'))
const MobileProbabilityChart = lazyChunk(
  () => import('./mobile-probability-chart'),
)
const PredictionViewChip = lazyChunk(() => import('./prediction-view-chip'))

export type MobileChartSurfaceProps = {
  /** What it is dressed for: the chart itself, or a sheet over it. */
  tab: MobileTab
  /** The chart is what you came for: it can be read and drawn on. */
  focus: boolean
  /** The price stands beside a sheet. */
  small: boolean
  /** A ticket with a price of its own is open. */
  strip: boolean
  /** Discover or the assistant hides all of it. */
  covered: boolean
  toolSheet: ChartToolSheetView | null
  tools: ReactNode
  /** Drawn over the plot, and told what part of it is in view. */
  overlay: (visible: ChartStrip) => ReactNode
  /** Back to the chart. */
  onDismiss: () => void
  onSwitchVenue: () => void
  venueLabel: string
  /** The indicator whose settings are open on the chart. */
  setupId: string | null
  onSetup: (id: string | null) => void
}

export function MobileChartSurface(props: MobileChartSurfaceProps) {
  const candleData = useOptionalCandleData()
  const hasSnapshot = candleData?.hasSnapshot ?? false

  // `useMobileFocus` and not `useChartConfig`: the config object changes on
  // every tool armed and every drawing edited, the focus only with the market.
  const { focusedClass, focusedPair, focusedVenue } = useMobileFocus()
  const credentialGate = useMarketCredentialGate(focusedVenue)
  // Directory pin first, venue asset class second: neither reads a stream.
  const isPrediction = useIsPredictionPair(focusedPair, focusedVenue)

  /** The newest price, for whoever has to find it on the chart. */
  const priceRef = useRef<number | null>(null)
  priceRef.current = candleData?.latestCandle?.close ?? null

  /**
   * Odds by default on a prediction. Kept across contracts and sessions: a
   * trader who wants candles on event markets wants them on the next one too.
   */
  const [predictionView, setPredictionView] =
    usePersistedState<PredictionChartView>(
      'mobile.predictions.chartView',
      'odds',
    )

  /**
   * The odds need an EVENT, and a link opened cold does not carry one: the
   * siblings are found by the heading the directory pin recorded. The pair key
   * alone still has candles, so without a field to draw the chart falls back
   * to them. Keyed to the market, so the next contract tries again, and folded
   * while rendering so the fallback lands in the frame that reports it.
   */
  const [eventless, setEventless] = useState<string | null>(null)
  const marketKey = `${focusedVenue}:${focusedPair}`
  const hasField = eventless !== marketKey
  const reportEventless = useCallback(
    (missing: boolean) => setEventless(missing ? marketKey : null),
    [marketKey],
  )

  // The venue change has to be remembered by something that outlives the
  // notice: the switch and the cleared candles happen in the SAME render, so
  // whoever is mounted afterwards would compare a venue with itself. The write
  // is a pure fold (`advanceChartSwitch`), idempotent under StrictMode.
  const switchRef = useRef(initialChartSwitchState(focusedVenue))
  switchRef.current = advanceChartSwitch(
    switchRef.current,
    focusedVenue,
    hasSnapshot,
  )

  return (
    <Surface
      {...props}
      credentialState={credentialGate.state}
      desktopOnly={candleData?.desktopOnly ?? false}
      hasSnapshot={hasSnapshot}
      isPrediction={isPrediction}
      marketKey={marketKey}
      noData={candleData?.noData ?? false}
      onEventless={reportEventless}
      onPredictionView={setPredictionView}
      // Hidden, not disabled, when there is no field to draw: a switch whose
      // other half does nothing is worse than no switch.
      predictionView={isPrediction && hasField ? predictionView : null}
      priceRef={priceRef}
      // A token and an event contract name their own venue, so nothing here
      // may offer another one.
      venueBound={isVenueBoundClass(focusedClass)}
      venueChanged={switchRef.current.venueChanged}
    />
  )
}

const Surface = memo(function Surface({
  tab,
  focus,
  small,
  strip,
  covered,
  toolSheet,
  tools,
  overlay,
  onDismiss,
  onSwitchVenue,
  onSetup,
  setupId,
  venueLabel,
  credentialState,
  desktopOnly,
  hasSnapshot,
  isPrediction,
  marketKey,
  noData,
  onEventless,
  onPredictionView,
  predictionView,
  priceRef,
  venueBound,
  venueChanged,
}: MobileChartSurfaceProps & {
  credentialState: 'ok' | 'sealed' | 'missing'
  desktopOnly: boolean
  hasSnapshot: boolean
  isPrediction: boolean
  marketKey: string
  noData: boolean
  onEventless: (missing: boolean) => void
  onPredictionView: (view: PredictionChartView) => void
  /** Null on anything that is not an event contract with a field. */
  predictionView: PredictionChartView | null
  priceRef: RefObject<number | null>
  venueBound: boolean
  venueChanged: boolean
}) {
  const { chartRef, chartTimeframe } = useChartConfig()
  const [axisOpen, setAxisOpen] = useState(false)
  const unusualAxis = useUnusualAxis()
  const plotRef = useRef<HTMLDivElement | null>(null)
  const { shift, strip: visible } = useChartStrip({
    on: strip,
    plotRef,
    chartRef,
    priceRef,
    marketKey: `${marketKey}:${chartTimeframe}`,
  })

  // Pairlens opens on Discover, which lies over the chart, and a chart is a
  // third of the work of the first screen. So it is built right after that one
  // is on the glass, or at once for somebody who is looking at it.
  const [built, setBuilt] = useState(!covered)
  if (!covered && !built) setBuilt(true)
  useEffect(() => {
    if (!built) return afterPaint(() => setBuilt(true))
  }, [built])

  const odds = predictionView === 'odds'
  // Ahead of `noData`: without a key nothing was ever asked for, so "no data"
  // would blame the venue.
  const locked = credentialState !== 'ok'
  // The odds draw from the history of the whole field and never read the
  // candle stream, so the stream's verdict is not about them.
  const empty = noData && !hasSnapshot && !odds
  const nothing = locked || desktopOnly || empty
  // The candles are cleared the moment another market is asked for, so "none
  // yet" IS waiting, and it ends: a venue that never answers becomes `noData`.
  const waiting = !nothing && !hasSnapshot && !odds

  if (desktopOnly && !locked) {
    return <DesktopVenueWall venueBound={venueBound} venueLabel={venueLabel} />
  }

  return (
    <>
      <PriceReadout
        faded={nothing}
        onPress={focus ? undefined : onDismiss}
        size={small ? 'small' : 'big'}
      />

      {odds ? (
        <div className="pl-times" data-off={small ? '' : undefined}>
          <Suspense fallback={null}>
            <PredictionLine />
            <PredictionViewChip onChange={onPredictionView} view="odds" />
          </Suspense>
        </div>
      ) : nothing ? null : (
        <>
          <TimeframeRow
            chip={
              tab === 'trade' ||
              toolSheet === 'tools' ||
              toolSheet === 'indicators'
            }
            small={small}
          >
            {predictionView ? (
              <Suspense fallback={null}>
                <PredictionViewChip
                  onChange={onPredictionView}
                  view="candles"
                />
              </Suspense>
            ) : null}
            {/* The row of a prediction is full already. What it cannot do
                without is the way back from percentages. */}
            {predictionView && !unusualAxis ? null : (
              <ChartAxisChip
                onPress={() => setAxisOpen(!axisOpen)}
                open={axisOpen}
              />
            )}
          </TimeframeRow>
          {axisOpen && !small ? (
            <ChartAxisPanel
              isPrediction={isPrediction}
              onClose={() => setAxisOpen(false)}
            />
          ) : null}
        </>
      )}

      <div
        className="pl-chart-zone"
        data-covered={covered ? '' : undefined}
        data-odds={odds ? '' : undefined}
        data-strip={strip ? '' : undefined}
        data-tool={toolSheet ?? undefined}
        style={{ '--pl-strip-shift': `${shift}px` } as CSSProperties}
      >
        <div
          className="pl-plot"
          data-move="plot"
          data-waiting={waiting ? '' : undefined}
          ref={plotRef}
        >
          {locked ? (
            <ChartCredentialsRequired
              state={credentialState}
              venueLabel={venueLabel}
            />
          ) : empty ? (
            <ChartUnavailable
              onSwitchVenue={onSwitchVenue}
              venueBound={venueBound}
              venueLabel={venueLabel}
            />
          ) : odds ? (
            <Suspense fallback={null}>
              <MobileProbabilityChart onEventless={onEventless} />
            </Suspense>
          ) : built ? (
            <MobileChart
              focus={focus}
              isPrediction={isPrediction}
              onSetup={onSetup}
              setupId={setupId}
            />
          ) : null}

          {/* The odds have no price scale to point at, so no draggable price
              either: the ticket's own field still works. */}
          {nothing || odds ? null : overlay(visible)}

          {/* What is left of the chart above a sheet is the way back to it. */}
          {focus || nothing ? null : (
            <button
              aria-hidden
              className="pl-plot-back"
              onClick={onDismiss}
              tabIndex={-1}
              type="button"
            />
          )}
        </div>
        {waiting ? (
          <ChartWaiting venueChanged={venueChanged} venueLabel={venueLabel} />
        ) : null}
        {odds || nothing ? null : tools}
      </div>
    </>
  )
})

/** Which market is on its way, in the corner of a chart that is not here yet. */
function ChartWaiting({
  venueChanged,
  venueLabel,
}: {
  venueChanged: boolean
  venueLabel: string
}) {
  const { t } = useTranslation()
  const { focusedVenue } = useMobileFocus()
  const { markets } = useAvailableMarkets()
  const mark = markets.find((m) => m.value === focusedVenue)?.iconUrl
  return (
    <span className="pl-chart-waiting" role="status">
      {mark ? <img alt="" src={mark} /> : null}
      {venueChanged
        ? t('layout.paneTransition.switchingTo', { venue: venueLabel })
        : t('layout.paneTransition.switching')}
    </span>
  )
}
