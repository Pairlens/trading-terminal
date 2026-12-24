// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Placing a drawing with a finger, one point at a time.
 *
 * Arming a tool parks a reticle on the chart. The chart walks up to the row
 * with the market, over the live price and the timeframes, and the room it
 * leaves behind holds the price you are pointing at and the button that sets
 * it. So nothing the finger needs is over the bars, and nothing is resized.
 *
 * Dragging anywhere moves the reticle, floated ~48px above the fingertip so
 * the hand never covers the thing it is aiming; the chart itself does not pan,
 * because this layer eats the gesture before the engine's canvas sees it. The
 * magnet chip counts here too: near a bar's open, high, low or close the
 * reticle takes exactly that price, and says which one it is.
 *
 * The completed object is created with an `addDrawing` command, which lands in
 * the same store, fires the same `drawingsChange` and is written by the same
 * debounced `handleDrawingsChange` as a drawing made with a mouse: a placed
 * line survives a reload for exactly the reason a dragged one does. Shape
 * construction lives in `drawing-placement.ts`, pure and tested.
 *
 * It is PORTALED to the body and positioned over the measured chart rect: the
 * chart wrapper is `isolate`d and the engine's canvases climb to z-30 in it.
 *
 * Per-tick discipline: nothing here subscribes to a stream context. The
 * readout is derived from the reticle's pixel position through the engine's
 * own `coordinateToPrice` / `coordinateToTime`, refreshed when the visible
 * range moves, so a streaming ticker costs this component zero renders.
 */
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { CHART_TIME_AXIS_HEIGHT } from '../lib/mobile-geometry'
import { priceEms } from '../lib/price-width'
import { useKeyboardInset } from '../lib/use-keyboard-inset'
import { useMobileFocus } from '../mobile-focus-context'
import { BigButton } from '../primitives/phone-kit'
import { findBarByTs, showsClock } from './chart-inspect'
import {
  buildPlacedDrawing,
  centreOfPlot,
  clampToPlot,
  nearestBarPrice,
  placementPointCount,
  reticleForTouch,
  toolTakesContent,
} from './drawing-placement'
import { FingerMarks, useFrameRect } from './finger-marks'
import type { BarPart, PlacementFrame, ReticlePoint } from './drawing-placement'
import type {
  ChartBar,
  DrawingPoint,
  DrawingToolType,
} from '@pairlens/fast-financial-charts/types'
import type {
  FormEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from 'react'
import { findDrawingTool } from '@/components/terminal/drawing-tool-catalog'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { drawingToolKey } from '@/lib/chart-drawing-tools'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import {
  formatChartPrice,
  formatPredictionChartPrice,
} from '@/lib/format-price'
import { shortMoment } from '@/lib/format-time'
import { haptic } from '@/lib/haptics'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

export type CrosshairPlacementProps = {
  /** The chart's own box: measured, not assumed, so the reticle maps 1:1. */
  frameRef: RefObject<HTMLDivElement | null>
  /** The price gutter, in px. Mirrors the theme `MobileChart` hands the engine. */
  priceAxisWidth: number
}

/** The points already set, in px. */
const HANDLE = 11

const PART_KEY: Record<BarPart, string> = {
  open: 'mobile.drawing.at.open',
  high: 'mobile.drawing.at.high',
  low: 'mobile.drawing.at.low',
  close: 'mobile.drawing.at.close',
}

export default memo(function CrosshairPlacement({
  frameRef,
  priceAxisWidth,
}: CrosshairPlacementProps) {
  const { activeTool, activeToolMeta } = useChartConfig()
  useChartRaised(activeTool !== null)
  if (!activeTool) return null
  return (
    <PlacementLayer
      // Switching tools mid-placement restarts placement rather than carrying
      // half a channel into a trend line.
      key={drawingToolKey(activeTool, activeToolMeta)}
      frameRef={frameRef}
      meta={activeToolMeta}
      priceAxisWidth={priceAxisWidth}
      tool={activeTool}
    />
  )
})

/**
 * The chart stands under the top bar for as long as this is on (stage.css).
 *
 * A class on the document, as reading a bar does it: the zone is two
 * components above, and a re-render up there would redraw the whole chart.
 * Leaving through another tab is not walked back: the stage measures the chart
 * at that moment and moves it itself.
 */
function useChartRaised(on: boolean) {
  useEffect(() => {
    if (!on) return
    const root = document.documentElement
    root.classList.add('pl-chart-placing')
    return () => root.classList.remove('pl-chart-placing')
  }, [on])
}

/** Walks the chart back down when the drawing is done or given up. */
function lowerChart() {
  if (prefersReducedMotion()) return
  const zone = document.querySelector<HTMLElement>('.pl-chart-zone')
  if (!zone) return
  const { translate } = getComputedStyle(zone)
  if (translate === 'none') return
  zone.animate([{ translate }, { translate: '0 0' }], {
    duration: 320,
    easing: 'cubic-bezier(.3,1.05,.4,1)',
  })
}

function PlacementLayer({
  frameRef,
  priceAxisWidth,
  tool,
  meta,
}: CrosshairPlacementProps & {
  tool: DrawingToolType
  meta: Record<string, unknown> | null
}) {
  const { t, i18n } = useTranslation()
  const {
    chartRef,
    chartSeries,
    chartTimeframe,
    crosshairMode,
    drawingStyleDefaults,
    drawingToolMode,
  } = useChartConfig()
  const { applyTool, runCommand } = useChartActions()
  const { focusedPair, focusedVenue } = useMobileFocus()
  const prediction = useIsPredictionPair(focusedPair, focusedVenue)

  const rect = useFrameRect(frameRef)
  const [reticle, setReticle] = useState<ReticlePoint | null>(null)
  const [placed, setPlaced] = useState<Array<DrawingPoint>>([])
  /** Non-null only during the text step of a text-bearing tool. */
  const [content, setContent] = useState<string | null>(null)
  // The reticle sits still while the chart scrolls under it, so the readout
  // has to re-read on every visible-range change. A counter, not the range:
  // the values are pulled imperatively from the engine.
  const [, refreshReadout] = useReducer((n: number) => n + 1, 0)
  /** A tool that stays armed: what is drawn stays, so leaving is no cancel. */
  const [drawn, setDrawn] = useState(false)
  const captureRef = useRef<HTMLDivElement | null>(null)
  const keyboard = useKeyboardInset(content !== null)
  // `data()` clones the whole buffer, and a drag is a stream of moves.
  const bars = useRef<{ value: ReadonlyArray<ChartBar>; stale: boolean }>({
    value: [],
    stale: true,
  })

  const needed = placementPointCount(tool)

  // ── Keep the readout honest while bars arrive ──
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    return chart.subscribe((event) => {
      if (event.type === 'stateChange' && event.payload.reason === 'data') {
        bars.current.stale = true
      }
      if (
        event.type === 'visibleTimeRangeChange' ||
        event.type === 'sizeChange'
      ) {
        bars.current.stale = true
        refreshReadout()
      }
    })
  }, [chartRef])

  const frame: PlacementFrame | null = rect
    ? {
        width: rect.width,
        height: rect.height,
        priceAxisWidth,
        timeAxisHeight: CHART_TIME_AXIS_HEIGHT,
      }
    : null

  // Until the first drag the reticle rests in the middle of the plot; after
  // one it is re-clamped every render so a viewport resize can never strand it
  // in the price gutter.
  const at = frame
    ? reticle
      ? clampToPlot(reticle, frame)
      : centreOfPlot(frame)
    : null

  /** What the reticle points at, once the bars and the magnet had their say. */
  const aim = (): {
    x: number
    y: number
    point: DrawingPoint
    part: BarPart | null
  } | null => {
    const chart = chartRef.current
    if (!chart || !at) return null
    const ts = chart.coordinateToTime(at.x)
    const price = chart.coordinateToPrice(at.y)
    if (price == null || ts == null) return null
    const x = chart.timeToCoordinate(ts) ?? at.x
    if (bars.current.stale) bars.current = { value: chart.data(), stale: false }
    const bar =
      crosshairMode === 'magnet' ? findBarByTs(bars.current.value, ts) : null
    const near = bar
      ? nearestBarPrice(bar, at.y, (value) => chart.priceToCoordinate(value))
      : null
    return near
      ? { x, y: near.y, point: { ts, price: near.price }, part: near.part }
      : { x, y: at.y, point: { ts, price }, part: null }
  }
  const aimed = aim()

  const commit = useCallback(
    (points: Array<DrawingPoint>, text?: string) => {
      const drawing = buildPlacedDrawing({
        tool,
        meta,
        points,
        seriesId: chartSeries[0]?.id,
        styleDefaults: drawingStyleDefaults,
        content: text,
      })
      if (!drawing) return

      // The engine keeps one measurement at a time; a placed one must not
      // leave a trail the dragged one would have replaced.
      if (tool === 'measure') {
        const snapshot = chartRef.current?.getSnapshot()
        for (const existing of snapshot?.drawings ?? []) {
          if (existing.type === 'measure') {
            runCommand({ type: 'removeDrawing', payload: { id: existing.id } })
          }
        }
      }

      runCommand({ type: 'addDrawing', payload: drawing })
      setPlaced([])
      setContent(null)
      setReticle(null)
      setDrawn(true)

      // Mirrors the engine's post-draw behaviour: single-use disarms, sticky
      // stays armed for the next one, and measure is always sticky.
      if (drawingToolMode === 'single-use' && tool !== 'measure') {
        lowerChart()
        applyTool(null)
      }
    },
    [
      applyTool,
      chartRef,
      chartSeries,
      drawingStyleDefaults,
      drawingToolMode,
      meta,
      runCommand,
      tool,
    ],
  )

  const confirmPoint = () => {
    if (!aimed) return
    haptic('impact')
    const next = [...placed, aimed.point]
    if (next.length < needed) {
      setPlaced(next)
      return
    }
    if (toolTakesContent(tool)) {
      setPlaced(next)
      setContent('')
      return
    }
    commit(next)
  }

  const cancel = () => {
    lowerChart()
    applyTool(null)
  }

  const movePointer = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!rect || !frame) return
      setReticle(
        reticleForTouch(
          { x: event.clientX - rect.left, y: event.clientY - rect.top },
          frame,
        ),
      )
    },
    [frame, rect],
  )

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      captureRef.current?.setPointerCapture(event.pointerId)
      movePointer(event)
    },
    [movePointer],
  )

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!captureRef.current?.hasPointerCapture(event.pointerId)) return
      movePointer(event)
    },
    [movePointer],
  )

  const option = useMemo(
    () => findDrawingTool(drawingToolKey(tool, meta)),
    [meta, tool],
  )
  const toolLabel = option ? t(option.labelKey) : tool

  if (!rect || !frame || !at || typeof document === 'undefined') return null

  const plotWidth = Math.max(0, frame.width - frame.priceAxisWidth)
  const plotHeight = Math.max(0, frame.height - frame.timeAxisHeight)
  const formatValue = prediction ? formatPredictionChartPrice : formatChartPrice
  const price = aimed ? formatValue(aimed.point.price) : null
  const when = aimed
    ? showsClock(chartTimeframe)
      ? shortMoment(aimed.point.ts, i18n.language)
      : new Intl.DateTimeFormat(i18n.language, {
          day: 'numeric',
          month: 'short',
        }).format(aimed.point.ts)
    : null

  // Confirmed points come back to pixels through the engine so the guide
  // tracks the bars it was anchored to rather than the screen it was tapped on.
  const anchors = placed.flatMap((point) => {
    const x = chartRef.current?.timeToCoordinate(point.ts)
    const y = chartRef.current?.priceToCoordinate(point.price)
    return x == null || y == null ? [] : [{ x, y }]
  })
  const cursor = content === null ? (aimed ?? at) : null
  const guide = cursor ? [...anchors, cursor] : anchors

  return createPortal(
    <div aria-label={t('mobile.drawing.placementLabel')} role="group">
      <div
        className="pointer-events-none fixed z-[36] overflow-hidden"
        style={{
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        }}
      >
        {/* The guide through the points set so far and the reticle. */}
        {guide.length > 1 ? (
          <svg
            aria-hidden
            className="absolute inset-0 h-full w-full"
            viewBox={`0 0 ${frame.width} ${frame.height}`}
          >
            <polyline
              fill="none"
              points={guide.map((p) => `${p.x},${p.y}`).join(' ')}
              stroke="var(--primary)"
              strokeDasharray="6 5"
              strokeLinecap="round"
              strokeWidth={2}
            />
          </svg>
        ) : null}

        {cursor ? (
          <FingerMarks
            plotHeight={plotHeight}
            plotWidth={plotWidth}
            price={price}
            priceAxisWidth={priceAxisWidth}
            time={null}
            x={cursor.x}
            y={cursor.y}
          />
        ) : null}

        {anchors.map((anchor, index) => (
          <span
            aria-hidden
            className="pl-point-set absolute rounded-full bg-primary"
            key={index}
            style={{
              width: HANDLE,
              height: HANDLE,
              left: anchor.x - HANDLE / 2,
              top: anchor.y - HANDLE / 2,
            }}
          />
        ))}
        {cursor ? (
          <span
            aria-hidden
            className="absolute flex size-[24px] items-center justify-center rounded-full bg-primary"
            style={{ left: cursor.x - 12, top: cursor.y - 12 }}
          >
            <span className="size-2 rounded-full bg-primary-foreground" />
          </span>
        ) : null}

        {/* It is the whole chart on purpose: a placement drag has to be
            catchable wherever the thumb happens to land, and the engine must
            not receive it or the chart would pan under the reticle. */}
        {content === null ? (
          <div
            className="pointer-events-auto absolute inset-0 touch-none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            ref={captureRef}
          />
        ) : null}
      </div>

      <form
        className="pl-placing"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          if (content === null) confirmPoint()
          else commit(placed, content)
        }}
        style={keyboard > 0 ? { bottom: keyboard } : undefined}
      >
        {content === null ? (
          <p className="grid gap-1.5">
            <b
              className="font-display leading-none font-semibold tracking-[-0.06em] tabular-nums"
              style={{
                fontSize: `min(56px, calc((100vw - 32px) / ${priceEms(price ?? '--')}))`,
              }}
            >
              {price ?? '--'}
            </b>
            <span className="h-[1.4em] text-[13.5px] leading-[1.4] text-muted-foreground">
              {when && aimed?.part ? t(PART_KEY[aimed.part], { when }) : when}
            </span>
          </p>
        ) : (
          <input
            aria-label={t('mobile.drawing.textLabel')}
            autoComplete="off"
            autoFocus
            className="h-14 w-full min-w-0 bg-transparent font-display text-[40px] font-semibold tracking-[-0.055em] text-foreground caret-primary outline-none placeholder:text-raised placeholder:opacity-100"
            enterKeyHint="done"
            onChange={(event) => setContent(event.target.value)}
            placeholder={t('mobile.drawing.textPlaceholder')}
            value={content}
          />
        )}

        <p className="flex items-center gap-2.5 text-[15px] leading-tight font-medium">
          {needed > 1 ? (
            <span aria-hidden className="flex shrink-0 gap-1">
              {Array.from({ length: needed }, (_, index) => (
                <span
                  className={cn(
                    'h-2 rounded-full transition-colors duration-200',
                    needed > 4 ? 'w-2.5' : 'w-[18px]',
                    index < placed.length
                      ? 'bg-primary'
                      : index === placed.length
                        ? 'bg-primary/55'
                        : 'bg-raised',
                  )}
                  key={index}
                />
              ))}
            </span>
          ) : null}
          <span className="min-w-0">
            {needed > 1 && content === null
              ? t('mobile.drawing.toolStep', {
                  tool: toolLabel,
                  current: placed.length + 1,
                  total: needed,
                })
              : toolLabel}{' '}
            {content === null ? (
              <span className="font-normal text-muted-foreground">
                {t('mobile.drawing.dragHint')}
              </span>
            ) : null}
          </span>
        </p>

        <div className="flex gap-2">
          <BigButton className="w-auto" onClick={cancel} tone="well">
            {t(
              drawn && placed.length === 0
                ? 'mobile.drawing.done'
                : 'mobile.drawing.cancel',
            )}
          </BigButton>
          <BigButton className="flex-1" tone="primary" type="submit">
            {t(
              content === null
                ? 'mobile.drawing.setPoint'
                : 'mobile.drawing.done',
            )}
          </BigButton>
        </div>
      </form>
    </div>,
    document.body,
  )
}
