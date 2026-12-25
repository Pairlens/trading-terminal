// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { cn } from '@pairlens/ui'
import { FastFinancialChart } from '@pairlens/fast-financial-charts/react'
import { usePanePair } from '@pairlens/plugin-sdk'
import type {
  ChartSeriesInput,
  FastFinancialChartRef,
  PrimitiveCoordinateHelpers,
  PrimitivePaneRenderContext,
  Timeframe,
} from '@pairlens/fast-financial-charts/types'

import type {
  HeatmapDataStore,
  HeatmapSample,
} from '@/hooks/use-liquidity-heatmap'
import {
  useOptionalCandleData,
  useOptionalChartConfig,
  useOptionalOrderbookData,
} from '@/lib/chart-terminal-context'
import { CHART_LOCALIZATION, CHART_PRICE_SCALE } from '@/lib/chart-scale'
import { formatCompactUsd } from '@/lib/format-price'
import { PANE_FOOTNOTE } from '@/components/panes/pane-primitives'
import { Shimmer } from '@/components/panes/pane-skeletons'
import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import { PaneDataUnavailable } from '@/components/layout/pane-data-unavailable'
import { PaneCredentialsRequired } from '@/components/layout/pane-credentials-required'
import { useMarketCredentialGate } from '@/hooks/use-market-credential-gate'
import { usePairlensChartTheme } from '@/hooks/use-chart-theme'
import { usePairUnavailable } from '@/stores/pair-availability-store'
import {
  findFirstSampleIndex,
  useLiquidityHeatmapData,
} from '@/hooks/use-liquidity-heatmap'

// ── Colour ───────────────────────────────────────────────────────────

/**
 * One colour, more of it where more is waiting. Not green or red, because an
 * order waiting in the book has not gone either way yet, and not a rainbow,
 * whose steps read as kinds of thing rather than as amounts of one.
 *
 * The field gold is the brand's and no theme sets it, so the ramp is built
 * once. It is laid over whatever the chart is painted on, which is what makes
 * the same ramp work on a light board and a dark one.
 */
const LIQUIDITY_RGB = '221, 176, 73'
const MIN_CELL_ALPHA = 0.04
const MAX_CELL_ALPHA = 0.88

function cellAlpha(t: number): number {
  // A book is mostly thin, so the curve leaves the thin part quiet and spends
  // its contrast on the walls.
  return MIN_CELL_ALPHA + (MAX_CELL_ALPHA - MIN_CELL_ALPHA) * t ** 1.6
}

// Prebuilt fill-string LUT keyed by the quantized colour ramp (t → 0..LUT-1).
// The per-cell hot path just indexes this: no per-cell string building and no
// colour maths. The cell's `fade` is applied via ctx.globalAlpha (which
// multiplies the fillStyle alpha), so a single fade-independent string per
// bucket is enough.
const LIQ_LUT_SIZE = 256
const LIQ_FILL_LUT: Array<string> = Array.from(
  { length: LIQ_LUT_SIZE },
  (_, i) =>
    `rgba(${LIQUIDITY_RGB}, ${cellAlpha((i + 0.5) / LIQ_LUT_SIZE).toFixed(3)})`,
)

/** The same ramp for the legend, so what it explains is what was painted. */
// look-ok: the scale of the map
const LEGEND_RAMP = `linear-gradient(to right, ${[0, 0.25, 0.5, 0.75, 1]
  .map((t) => `rgba(${LIQUIDITY_RGB}, ${cellAlpha(t).toFixed(3)}) ${t * 100}%`)
  .join(', ')})`

// ── Bin drawing helper ───────────────────────────────────────────────

// Draws at the caller's current ctx.globalAlpha (used to fade projected
// columns). Fill colour comes from the prebuilt LUT, with no per-cell
// allocation. Neighbours share an edge and never overlap: these fills are
// translucent, so a pixel painted twice shows as a bright seam.
function drawBins(
  ctx: CanvasRenderingContext2D,
  sample: HeatmapSample,
  coords: PrimitiveCoordinateHelpers,
  maxLiquidity: number,
  x: number,
  w: number,
) {
  const { bins, priceLow, binSize } = sample
  const left = Math.round(x)
  const width = Math.max(1, Math.round(x + w) - left)
  for (let b = 0; b < bins.length; b++) {
    const val = bins[b]
    if (val <= 0) continue

    const binPriceBot = priceLow + b * binSize
    const top = Math.round(coords.priceToY(binPriceBot + binSize))
    const bottom = Math.round(coords.priceToY(binPriceBot))
    if (bottom <= top) continue

    // A square root, not a log: on a log scale nearly every level of a deep
    // book lands in the top fifth of the ramp and the walls disappear into it.
    const t = Math.sqrt(val / maxLiquidity)
    const idx = t >= 1 ? LIQ_LUT_SIZE - 1 : (t * LIQ_LUT_SIZE) | 0

    ctx.fillStyle = LIQ_FILL_LUT[idx]
    ctx.fillRect(left, top, width, bottom - top)
  }
}

// ── Primitive renderer ───────────────────────────────────────────────

/**
 * For each visible candle bar, finds all heatmap samples within that
 * bar's time range and renders them side by side. Bars without real
 * data show the latest orderbook snapshot projected backward with
 * fading alpha.
 */
function renderHeatmapPrimitive(
  renderCtx: PrimitivePaneRenderContext,
  store: HeatmapDataStore,
) {
  const { ctx, bars, viewport, coords } = renderCtx
  const { meta, samples } = store
  if (samples.length === 0 || meta.maxLiquidity <= 0 || meta.binSize <= 0)
    return

  const { maxLiquidity } = meta
  // The viewport's edges are fractional; paint every bar they cut through.
  const startIdx = Math.max(0, Math.floor(viewport.startIndex))
  const endIdx = Math.min(bars.length - 1, Math.ceil(viewport.endIndex))

  // The engine reuses this overlay context for every later draw and does not
  // save/restore around primitives — so start from a known alpha and never
  // leave it changed on return (projection is the only thing that fades it).
  ctx.globalAlpha = 1

  // Find the latest sample for projection
  const latestSample = samples[samples.length - 1] ?? null

  // Track which bars have real data so projection skips them
  const barsWithData = new Set<number>()

  // ── Draw real heatmap cells ────────────────────────────────────

  for (let i = startIdx; i <= endIdx; i++) {
    const bar = bars[i]
    if (!bar) continue

    const barStartTs = bar.ts
    const nextBar = bars[i + 1]
    const barEndTs = nextBar
      ? nextBar.ts
      : i > 0
        ? bar.ts + (bar.ts - bars[i - 1].ts)
        : bar.ts + 60_000

    const sampleStart = findFirstSampleIndex(samples, barStartTs)
    const sampleEnd = findFirstSampleIndex(samples, barEndTs)
    const count = sampleEnd - sampleStart
    if (count <= 0) continue

    barsWithData.add(i)

    // A bar is drawn around its middle, and its orders belong under all of it.
    const barX = coords.indexToX(i - 0.5)
    const barXEnd = coords.indexToX(i + 0.5)
    const barW = barXEnd - barX
    // One column per pixel at most. A quarter of an hour holds 900 samples and
    // is eleven pixels wide, so painting them all laid ninety coats of the
    // same translucent colour on each one.
    const columns = Math.max(1, Math.min(count, Math.round(barW)))
    const columnW = barW / columns

    for (let column = 0; column < columns; column++) {
      const last = Math.floor(((column + 1) * count) / columns) - 1
      const sample = samples[sampleStart + last]
      drawBins(
        ctx,
        sample,
        coords,
        maxLiquidity,
        barX + column * columnW,
        columnW,
      )
    }
  }

  // ── Project latest snapshot backward (fading) ──────────────────
  // Fill bars that have no real data with the latest orderbook
  // snapshot, fading alpha from right to left.

  if (latestSample) {
    // Find the rightmost bar with real data (or the last visible bar)
    let projectionAnchor = endIdx
    for (let i = endIdx; i >= startIdx; i--) {
      if (barsWithData.has(i)) {
        projectionAnchor = i
        break
      }
    }

    // Project leftward from the anchor
    const projectionBars = projectionAnchor - startIdx
    if (projectionBars > 0) {
      for (let i = projectionAnchor - 1; i >= startIdx; i--) {
        if (barsWithData.has(i)) continue

        // Fade: 1.0 at anchor → 0.0 at startIdx
        const distFromAnchor = projectionAnchor - i
        const fade = Math.max(0, 1 - distFromAnchor / projectionBars)
        if (fade < 0.02) break

        const barX = coords.indexToX(i - 0.5)
        const barXEnd = coords.indexToX(i + 0.5)
        const barW = barXEnd - barX

        ctx.globalAlpha = fade
        drawBins(ctx, latestSample, coords, maxLiquidity, barX, barW)
      }
      ctx.globalAlpha = 1
    }
  }
}

// ── Pane entry point ─────────────────────────────────────────────────

export function LiquidityHeatmapPane() {
  const { t } = useTranslation()
  const activePair = usePanePair()
  const orderbookData = useOptionalOrderbookData()
  const candleData = useOptionalCandleData()
  const chartConfig = useOptionalChartConfig()
  const market = chartConfig?.market ?? activePair?.market ?? ''
  const unavailable = usePairUnavailable(market, activePair?.pairKey ?? '')
  const credentialGate = useMarketCredentialGate(market)

  if (!activePair) {
    return <PanePairPicker />
  }

  // Before the pair-availability check, which cannot be trusted here: nothing
  // was ever subscribed, so "the venue doesn't list this pair" would be a
  // verdict on a request that was never made.
  if (credentialGate.state !== 'ok') {
    return (
      <PaneCredentialsRequired
        compact
        state={credentialGate.state}
        market={market}
        venueLabel={credentialGate.venueLabel}
      />
    )
  }

  // Checked before the snapshot gate below, which would otherwise spin on
  // "Loading candles…" forever for a pair the venue doesn't carry.
  if (unavailable) {
    return (
      <PaneDataUnavailable
        compact
        pairKey={activePair.pairKey}
        market={market}
      />
    )
  }

  if (!candleData?.hasSnapshot) {
    return (
      <div className="size-full" role="status">
        <Shimmer className="size-full rounded-lg" />
        <span className="sr-only">{t('terminal.status.loadingCandles')}</span>
      </div>
    )
  }

  return (
    <LiquidityHeatmapInner
      pairKey={activePair.pairKey}
      candles={candleData.candles}
      timeframe={(chartConfig?.timeframe as Timeframe) ?? '1m'}
      orderbookData={orderbookData}
    />
  )
}

// ── Inner component ──────────────────────────────────────────────────

function LiquidityHeatmapInner({
  pairKey,
  candles,
  timeframe,
  orderbookData,
}: {
  pairKey: string
  candles: Array<{
    ts: number
    open: number
    high: number
    low: number
    close: number
    volume: number
  }>
  timeframe: Timeframe
  orderbookData: ReturnType<typeof useOptionalOrderbookData>
}) {
  const { t } = useTranslation()
  const chartRef = useRef<FastFinancialChartRef | null>(null)
  const primitiveIdRef = useRef<string | null>(null)
  const theme = usePairlensChartTheme()

  // Accumulate orderbook samples (independent of candle timestamps)
  const heatmapStore = useLiquidityHeatmapData(orderbookData)

  // Chart series from shared candle data (matches main chart timeframe)
  const series = useMemo<Array<ChartSeriesInput>>(
    () => [
      {
        id: pairKey,
        label: pairKey,
        bars: candles.map((c) => ({
          ts: c.ts,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: c.volume,
        })),
      },
    ],
    [pairKey, candles],
  )

  // Nudge the chart to repaint by re-sending the last candle tick
  const nudgeRedraw = useCallback(() => {
    const ref = chartRef.current
    if (!ref) return
    const bars = ref.data(pairKey)
    if (!bars?.length) return
    const last = bars[bars.length - 1]
    ref.applyTick({
      seriesId: pairKey,
      ts: last.ts,
      price: last.close,
      volume: last.volume,
    })
  }, [pairKey])

  // Register the heatmap primitive when the chart is ready
  const handleReady = useCallback(
    (ref: FastFinancialChartRef) => {
      chartRef.current = ref

      if (primitiveIdRef.current) {
        ref.removePrimitive(primitiveIdRef.current)
      }

      const id = ref.addPrimitive({
        seriesId: pairKey,
        zOrder: 'behindSeries',
        paneRenderer: (ctx: PrimitivePaneRenderContext) => {
          renderHeatmapPrimitive(ctx, heatmapStore.current)
        },
      })
      primitiveIdRef.current = id

      // The chart already finished its initial render before the primitive
      // was added — force a repaint so it shows immediately.
      requestAnimationFrame(nudgeRedraw)
    },
    [pairKey, heatmapStore, nudgeRedraw],
  )

  // Clean up primitive on unmount
  useEffect(() => {
    return () => {
      if (chartRef.current && primitiveIdRef.current) {
        chartRef.current.removePrimitive(primitiveIdRef.current)
      }
    }
  }, [])

  // Force chart redraws when new heatmap data arrives. The legend's top end
  // moves with it, and only re-renders when the figure it prints does.
  const [heaviest, setHeaviest] = useState<string | null>(null)
  const versionRef = useRef(0)
  useEffect(() => {
    const id = setInterval(() => {
      const v = heatmapStore.current.version
      if (v !== versionRef.current) {
        versionRef.current = v
        const { maxLiquidity } = heatmapStore.current.meta
        setHeaviest(maxLiquidity > 0 ? formatCompactUsd(maxLiquidity) : null)
        nudgeRedraw()
      }
    }, 500)
    return () => clearInterval(id)
  }, [heatmapStore, nudgeRedraw])

  const defaultViewport = useMemo(
    () => ({ type: 'last-bars' as const, bars: 60 }),
    [],
  )

  const timeScale = useMemo(
    () => ({
      rightOffset: 5,
      fixLeftEdge: true,
      shiftVisibleRangeOnNewBar: true,
    }),
    [],
  )

  const interaction = useMemo(
    () => ({
      wheelZoom: true,
      dragPan: true,
      keyboardShortcuts: true,
      kineticScroll: { touch: true, mouse: true },
    }),
    [],
  )

  return (
    <div className="flex size-full flex-col gap-2 overflow-hidden">
      <div className="relative min-h-0 flex-1">
        <FastFinancialChart
          series={series}
          timeframe={timeframe}
          chartType="candles"
          theme={theme}
          className="size-full"
          defaultViewport={defaultViewport}
          timeScale={timeScale}
          priceScale={CHART_PRICE_SCALE}
          localization={CHART_LOCALIZATION}
          interaction={interaction}
          snapshotThrottleMs={120}
          onReady={handleReady}
        />
      </div>

      <p className={cn('flex shrink-0 items-center gap-2', PANE_FOOTNOTE)}>
        <span className="min-w-0 truncate">{t('liquidityHeatmap.legend')}</span>
        <span className="tabular-nums">$0</span>
        <span
          aria-hidden
          className="h-2 w-24 shrink rounded-sm"
          style={{ background: LEGEND_RAMP }}
        />
        <span className="tabular-nums">{heaviest ?? '…'}</span>
      </p>
    </div>
  )
}
