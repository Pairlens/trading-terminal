// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { createContext, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { MarketOption } from '@/hooks/use-available-markets'
import { CompareFeeds } from '@/components/terminal/compare-feeds'
import { useChartTerminalState } from '@/hooks/use-chart-terminal-state'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useLearnTokenName } from '@/hooks/use-pool-stats'
import { useActivePair } from '@/lib/active-pair-context'

export type ChartTerminalStateValue = ReturnType<typeof useChartTerminalState>

// ── Ticker Stream (updates on every ticker WS message ~1-3/sec) ─────

export type TickerStreamValue = Pick<
  ChartTerminalStateValue,
  | 'lastTradePrice'
  | 'bestBid'
  | 'bestAsk'
  | 'midPrice'
  | 'spread'
  | 'tradingStatus'
>

// ── Orderbook Stream (updates on every orderbook WS message ~1-5/sec)

export type OrderbookStreamValue = Pick<
  ChartTerminalStateValue,
  'orderbook' | 'baseTickSize' | 'orderbookStatus' | 'orderbookError'
>

// ── Candle Stream (updates on candle ticks ~1-3/sec) ─────────────────

export type CandleStreamValue = Pick<
  ChartTerminalStateValue,
  | 'candles'
  | 'latestCandle'
  | 'latestSignal'
  | 'signalScan'
  | 'status'
  | 'stale'
  | 'noData'
  | 'desktopOnly'
  | 'hasSnapshot'
  | 'errorMessage'
>

// ── Chart Config (changes on user interaction only) ──────────────────

export type ChartConfigValue = Pick<
  ChartTerminalStateValue,
  | 'market'
  | 'timeframe'
  | 'supportedTimeframes'
  | 'chartType'
  | 'isTradedAllDay'
  | 'isMemecoin'
  | 'chartValue'
  | 'axisReading'
  | 'isLogScale'
  | 'capScale'
  | 'crosshairMode'
  | 'priceScaleMode'
  | 'drawingToolMode'
  | 'showBidAsk'
  | 'invertedScale'
  | 'compareSymbols'
  | 'compareScaleMode'
  | 'comparePreview'
  | 'compareStates'
  | 'comparePanelOpen'
  | 'drawingsPanelOpen'
  | 'chartEpoch'
  | 'replayActive'
  | 'replayCursor'
  | 'replayTotal'
  | 'activeTool'
  | 'activeToolMeta'
  | 'drawingHistory'
  | 'drawingStyleDefaults'
  | 'activeIndicators'
  | 'indicatorPaletteOpen'
  | 'isFullscreen'
  | 'contextMenuState'
  | 'chartRef'
  | 'chartSeries'
  | 'chartTimeframe'
>

// ── Chart Actions (stable callbacks) ─────────────────────────────────

export type ChartActionsValue = Pick<
  ChartTerminalStateValue,
  | 'setMarket'
  | 'setTimeframe'
  | 'setChartType'
  | 'previewChartType'
  | 'setAxisReading'
  | 'setLogScale'
  | 'applyPriceScale'
  | 'setCrosshairMode'
  | 'setDrawingToolMode'
  | 'setShowBidAsk'
  | 'setInvertedScale'
  | 'setCompareScaleMode'
  | 'addCompareSymbol'
  | 'removeCompareSymbol'
  | 'clearCompareSymbols'
  | 'previewCompareSymbol'
  | 'setComparePanelOpen'
  | 'setDrawingsPanelOpen'
  | 'handleChartViewportChange'
  | 'handleDrawingsChange'
  | 'handleChartReady'
  | 'startReplay'
  | 'exitReplay'
  | 'stepReplay'
  | 'toggleReplayPlay'
  | 'setReplaySpeed'
  | 'applyTool'
  | 'handleActiveToolChange'
  | 'addIndicator'
  | 'updateIndicator'
  | 'previewIndicators'
  | 'replaceIndicators'
  | 'removeIndicator'
  | 'removeAllIndicators'
  | 'updateDrawingStyleDefault'
  | 'setIndicatorPaletteOpen'
  | 'setIsFullscreen'
  | 'setContextMenuState'
  | 'runCommand'
>

// ── Contexts ─────────────────────────────────────────────────────────

const TickerStreamContext = createContext<TickerStreamValue | null>(null)
const OrderbookStreamContext = createContext<OrderbookStreamValue | null>(null)
const CandleStreamContext = createContext<CandleStreamValue | null>(null)
const ChartConfigContext = createContext<ChartConfigValue | null>(null)
const ChartActionsContext = createContext<ChartActionsValue | null>(null)

// ── Provider ─────────────────────────────────────────────────────────

type ChartTerminalProviderProps = {
  pairKey: string
  markets: Array<MarketOption>
  defaultMarket: string
  defaultTimeframe?: string
  /** Per-pane persistence scope — see useChartTerminalState options.scope. */
  stateScope?: string
  /** Venue owned from above (the chart route's URL) — see the same options. */
  marketOverride?: string
  /**
   * Asset class owned from above, for the shells that read it off an address.
   * See `useChartTerminalState`'s option of the same name: it exists so the
   * stale-venue correction never substitutes a venue that is half of the
   * instrument's identity.
   */
  instrumentClass?: InstrumentClass
  onMarketChange?: (market: string) => void
  /** Whoever decides the timeframe hears of a change instead of the chart. */
  onTimeframeChange?: (timeframe: string) => void
  children: ReactNode
}

export function ChartTerminalProvider({
  pairKey,
  markets,
  defaultMarket,
  defaultTimeframe,
  stateScope,
  marketOverride,
  instrumentClass,
  onMarketChange,
  onTimeframeChange,
  children,
}: ChartTerminalProviderProps) {
  const state = useChartTerminalState(pairKey, {
    availableMarkets: markets,
    defaultMarket,
    defaultTimeframe,
    scope: stateScope,
    marketOverride,
    instrumentClass,
    onMarketChange,
    onTimeframeChange,
  })
  useLearnTokenName(state.market, pairKey)

  const tickerStream = useMemo<TickerStreamValue>(
    () => ({
      lastTradePrice: state.lastTradePrice,
      bestBid: state.bestBid,
      bestAsk: state.bestAsk,
      midPrice: state.midPrice,
      spread: state.spread,
      tradingStatus: state.tradingStatus,
    }),
    [
      state.lastTradePrice,
      state.bestBid,
      state.bestAsk,
      state.midPrice,
      state.spread,
      state.tradingStatus,
    ],
  )

  const orderbookStream = useMemo<OrderbookStreamValue>(
    () => ({
      orderbook: state.orderbook,
      baseTickSize: state.baseTickSize,
      orderbookStatus: state.orderbookStatus,
      orderbookError: state.orderbookError,
    }),
    [
      state.orderbook,
      state.baseTickSize,
      state.orderbookStatus,
      state.orderbookError,
    ],
  )

  const candleStream = useMemo<CandleStreamValue>(
    () => ({
      candles: state.candles,
      latestCandle: state.latestCandle,
      latestSignal: state.latestSignal,
      signalScan: state.signalScan,
      status: state.status,
      stale: state.stale,
      noData: state.noData,
      desktopOnly: state.desktopOnly,
      hasSnapshot: state.hasSnapshot,
      errorMessage: state.errorMessage,
    }),
    [
      state.candles,
      state.latestCandle,
      state.latestSignal,
      state.signalScan,
      state.status,
      state.stale,
      state.noData,
      state.desktopOnly,
      state.hasSnapshot,
      state.errorMessage,
    ],
  )

  const chartConfig = useMemo<ChartConfigValue>(
    () => ({
      market: state.market,
      timeframe: state.timeframe,
      supportedTimeframes: state.supportedTimeframes,
      chartType: state.chartType,
      isTradedAllDay: state.isTradedAllDay,
      isMemecoin: state.isMemecoin,
      chartValue: state.chartValue,
      axisReading: state.axisReading,
      isLogScale: state.isLogScale,
      capScale: state.capScale,
      crosshairMode: state.crosshairMode,
      priceScaleMode: state.priceScaleMode,
      drawingToolMode: state.drawingToolMode,
      showBidAsk: state.showBidAsk,
      invertedScale: state.invertedScale,
      compareSymbols: state.compareSymbols,
      compareScaleMode: state.compareScaleMode,
      comparePreview: state.comparePreview,
      compareStates: state.compareStates,
      comparePanelOpen: state.comparePanelOpen,
      drawingsPanelOpen: state.drawingsPanelOpen,
      chartEpoch: state.chartEpoch,
      replayActive: state.replayActive,
      replayCursor: state.replayCursor,
      replayTotal: state.replayTotal,
      activeTool: state.activeTool,
      activeToolMeta: state.activeToolMeta,
      drawingHistory: state.drawingHistory,
      drawingStyleDefaults: state.drawingStyleDefaults,
      activeIndicators: state.activeIndicators,
      indicatorPaletteOpen: state.indicatorPaletteOpen,
      isFullscreen: state.isFullscreen,
      contextMenuState: state.contextMenuState,
      chartRef: state.chartRef,
      chartSeries: state.chartSeries,
      chartTimeframe: state.chartTimeframe,
    }),
    [
      state.market,
      state.timeframe,
      state.supportedTimeframes,
      state.chartType,
      state.isTradedAllDay,
      state.isMemecoin,
      state.chartValue,
      state.axisReading,
      state.isLogScale,
      state.capScale,
      state.crosshairMode,
      state.priceScaleMode,
      state.drawingToolMode,
      state.showBidAsk,
      state.invertedScale,
      state.compareSymbols,
      state.compareScaleMode,
      state.comparePreview,
      state.compareStates,
      state.comparePanelOpen,
      state.drawingsPanelOpen,
      state.chartEpoch,
      state.replayActive,
      state.replayCursor,
      state.replayTotal,
      state.activeTool,
      state.activeToolMeta,
      state.drawingHistory,
      state.drawingStyleDefaults,
      state.activeIndicators,
      state.indicatorPaletteOpen,
      state.isFullscreen,
      state.contextMenuState,
      state.chartSeries,
      state.chartTimeframe,
    ],
  )

  const chartActions = useMemo<ChartActionsValue>(
    () => ({
      setMarket: state.setMarket,
      setTimeframe: state.setTimeframe,
      setChartType: state.setChartType,
      previewChartType: state.previewChartType,
      setAxisReading: state.setAxisReading,
      setLogScale: state.setLogScale,
      applyPriceScale: state.applyPriceScale,
      setCrosshairMode: state.setCrosshairMode,
      setDrawingToolMode: state.setDrawingToolMode,
      setShowBidAsk: state.setShowBidAsk,
      setInvertedScale: state.setInvertedScale,
      setCompareScaleMode: state.setCompareScaleMode,
      addCompareSymbol: state.addCompareSymbol,
      removeCompareSymbol: state.removeCompareSymbol,
      clearCompareSymbols: state.clearCompareSymbols,
      previewCompareSymbol: state.previewCompareSymbol,
      setComparePanelOpen: state.setComparePanelOpen,
      setDrawingsPanelOpen: state.setDrawingsPanelOpen,
      handleChartViewportChange: state.handleChartViewportChange,
      handleDrawingsChange: state.handleDrawingsChange,
      handleChartReady: state.handleChartReady,
      startReplay: state.startReplay,
      exitReplay: state.exitReplay,
      stepReplay: state.stepReplay,
      toggleReplayPlay: state.toggleReplayPlay,
      setReplaySpeed: state.setReplaySpeed,
      applyTool: state.applyTool,
      handleActiveToolChange: state.handleActiveToolChange,
      addIndicator: state.addIndicator,
      updateIndicator: state.updateIndicator,
      previewIndicators: state.previewIndicators,
      replaceIndicators: state.replaceIndicators,
      removeIndicator: state.removeIndicator,
      removeAllIndicators: state.removeAllIndicators,
      updateDrawingStyleDefault: state.updateDrawingStyleDefault,
      setIndicatorPaletteOpen: state.setIndicatorPaletteOpen,
      setIsFullscreen: state.setIsFullscreen,
      setContextMenuState: state.setContextMenuState,
      runCommand: state.runCommand,
    }),
    [
      state.setMarket,
      state.setTimeframe,
      state.setChartType,
      state.previewChartType,
      state.setAxisReading,
      state.setLogScale,
      state.applyPriceScale,
      state.setCrosshairMode,
      state.setDrawingToolMode,
      state.setShowBidAsk,
      state.setInvertedScale,
      state.setCompareScaleMode,
      state.addCompareSymbol,
      state.removeCompareSymbol,
      state.clearCompareSymbols,
      state.previewCompareSymbol,
      state.setComparePanelOpen,
      state.setDrawingsPanelOpen,
      state.handleChartViewportChange,
      state.handleDrawingsChange,
      state.handleChartReady,
      state.startReplay,
      state.exitReplay,
      state.stepReplay,
      state.toggleReplayPlay,
      state.setReplaySpeed,
      state.applyTool,
      state.handleActiveToolChange,
      state.addIndicator,
      state.updateIndicator,
      state.previewIndicators,
      state.replaceIndicators,
      state.removeIndicator,
      state.removeAllIndicators,
      state.updateDrawingStyleDefault,
      state.setIndicatorPaletteOpen,
      state.setIsFullscreen,
      state.setContextMenuState,
      state.runCommand,
    ],
  )

  return (
    <ChartActionsContext value={chartActions}>
      <ChartConfigContext value={chartConfig}>
        <TickerStreamContext value={tickerStream}>
          <OrderbookStreamContext value={orderbookStream}>
            <CandleStreamContext value={candleStream}>
              <CompareFeeds
                entries={state.compareFeeds}
                timeframe={state.timeframe}
                onSnapshot={state.handleCompareSnapshot}
                onCandle={state.handleCompareCandle}
                onState={state.handleCompareState}
              />
              {children}
            </CandleStreamContext>
          </OrderbookStreamContext>
        </TickerStreamContext>
      </ChartConfigContext>
    </ChartActionsContext>
  )
}

// ── Config / action hooks ───────────────────────────────────────────

export function useChartConfig(): ChartConfigValue {
  const ctx = useContext(ChartConfigContext)
  if (!ctx)
    throw new Error(
      'useChartConfig must be used within a ChartTerminalProvider',
    )
  return ctx
}

export function useChartActions(): ChartActionsValue {
  const ctx = useContext(ChartActionsContext)
  if (!ctx)
    throw new Error(
      'useChartActions must be used within a ChartTerminalProvider',
    )
  return ctx
}

// ── Optional hooks (return null instead of throwing) ────────────────

export function useOptionalTickerData(): TickerStreamValue | null {
  return useContext(TickerStreamContext)
}

export function useOptionalOrderbookData(): OrderbookStreamValue | null {
  return useContext(OrderbookStreamContext)
}

export function useOptionalCandleData(): CandleStreamValue | null {
  return useContext(CandleStreamContext)
}

export function useOptionalChartConfig(): ChartConfigValue | null {
  return useContext(ChartConfigContext)
}

export function useOptionalChartActions(): ChartActionsValue | null {
  return useContext(ChartActionsContext)
}

// ── Auto Provider (mounts ChartTerminalProvider when active pair exists) ─

export function ChartTerminalAutoProvider({
  children,
}: {
  children: ReactNode
}) {
  const { activePair } = useActivePair()
  const { markets, defaultMarket } = useAvailableMarkets()

  if (!activePair || markets.length === 0) {
    return <>{children}</>
  }

  return (
    <ChartTerminalProvider
      pairKey={activePair.pairKey}
      markets={markets}
      defaultMarket={activePair.market ?? defaultMarket}
    >
      {children}
    </ChartTerminalProvider>
  )
}
