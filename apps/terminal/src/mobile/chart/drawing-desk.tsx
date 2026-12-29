// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Drawing on the phone's chart.
 *
 * The chart walks up to the row with the market, over the live price and the
 * timeframes, and the room it leaves behind holds one sheet: where the next
 * point goes, the words of a note, or the look of the drawing somebody has
 * selected. So nothing a finger needs lies over the candles, and nothing is
 * resized.
 *
 * It paints from a portal, over the measured place of the chart: the chart
 * keeps its own stacking, and its canvases go up to z-30 in it.
 *
 * Nothing here listens to a stream. What it says comes from the chart, when
 * the finger or the candles move.
 */
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { CHART_TIME_AXIS_HEIGHT } from '../lib/mobile-geometry'
import { useKeyboardInset } from '../lib/use-keyboard-inset'
import { useMobileFocus } from '../mobile-focus-context'
import { listenForPull } from '../stage/sheet-pull'
import { FingerMarks, useFrameRect } from './finger-marks'
import { PlaceFace } from './place-face'
import { StyleFace } from './style-face'
import { priceHeight } from './use-chart-strip'
import { usePlacing } from './use-placing'
import { WordsFace, WordsOnChart } from './words-face'
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'
import type { PlacementFrame } from './drawing-placement'
import type { PointerEvent, ReactNode, RefObject } from 'react'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import type { DrawingTool } from '@/lib/drawings/tools'
import { useDrawings } from '@/components/terminal/drawings/use-drawings'
import { useLineBell } from '@/components/terminal/drawings/use-line-bell'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { drawingToolKey } from '@/lib/chart-drawing-tools'
import { drawingHue } from '@/lib/drawing-look'
import { hueVars } from '@/lib/drawings/hue'
import { BY_HAND, findDrawingTool } from '@/lib/drawings/tools'
import { wordsOf } from '@/lib/drawings/write'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

type DrawingDeskProps = {
  /** The chart's own box: measured, so what lies on it is where it looks. */
  frameRef: RefObject<HTMLDivElement | null>
  events: ChartEvents
  /** The chart is what is being looked at, and not a strip above a sheet. */
  focus: boolean
  formatPrice: (value: number) => string
  /** The room for the prices, in px, as `MobileChart` tells the engine. */
  priceAxisWidth: number
}

type Writing = { id: string; isNew: boolean }

export default memo(function DrawingDesk(props: DrawingDeskProps) {
  const { events, focus } = props
  const { activeTool, activeToolMeta, chartRef } = useChartConfig()
  const { drawings, selectedId } = useDrawings(chartRef, events)
  const [writing, setWriting] = useState<Writing | null>(null)

  useEffect(
    () =>
      events.subscribe((event) => {
        if (event.type !== 'drawingWordsRequest') return
        const { drawingId, isNew } = event.payload
        setWriting({ id: drawingId, isNew })
      }),
    [events],
  )

  const byId = (id: string | null | undefined) =>
    drawings.find((drawing) => drawing.id === id)
  const written = byId(writing?.id)
  const tool = activeTool
    ? findDrawingTool(drawingToolKey(activeTool, activeToolMeta))
    : undefined
  const selected = byId(selectedId)
  const isOpen =
    focus && Boolean(written ?? tool ?? (selected?.visible && selected))
  useChartRaised(isOpen, focus)

  if (!isOpen) return null
  return (
    <OpenDesk
      {...props}
      isNew={writing?.isNew ?? false}
      onWrite={setWriting}
      count={drawings.length}
      selected={selected}
      tool={tool}
      written={written}
    />
  )
})

/**
 * The chart stands under the top row for as long as this is on (stage.css).
 *
 * A class on the document, as reading a bar does it: the zone is two
 * components above, and a render up there would draw the whole chart again.
 * It walks back down only if somebody is still looking at it. On the way to
 * another tab the stage measures the chart and moves it itself.
 */
function useChartRaised(on: boolean, focus: boolean) {
  const isLookedAt = useRef(focus)
  isLookedAt.current = focus
  useEffect(() => {
    if (!on) return
    const root = document.documentElement
    root.classList.add('pl-chart-placing')
    return () => {
      const zone = document.querySelector<HTMLElement>('.pl-chart-zone')
      const from = zone ? getComputedStyle(zone).translate : 'none'
      root.classList.remove('pl-chart-placing')
      if (!zone || from === 'none') return
      if (!isLookedAt.current || prefersReducedMotion()) return
      zone.animate([{ translate: from }, { translate: '0 0' }], {
        duration: 320,
        easing: 'cubic-bezier(.3,1.05,.4,1)',
      })
    }
  }, [on])
}

/** Half a line of words, and some air under it. */
const UNDER_WORDS = 40

/**
 * How much further up the chart goes, so that what is typed can be read on it:
 * with a keyboard on the screen there is not much left of the lower half.
 */
function useWordsLift({
  y,
  sheetTop,
  frameRef,
}: {
  /** Of the words, on the chart. Null while nobody writes. */
  y: number | null
  sheetTop: number
  frameRef: RefObject<HTMLElement | null>
}): number {
  const [lift, setLift] = useState(0)
  useLayoutEffect(() => {
    const zone = frameRef.current?.closest<HTMLElement>('.pl-chart-zone')
    // While somebody draws, the chart begins where the price did.
    const price = zone?.parentElement?.querySelector<HTMLElement>('.pl-hero')
    if (y === null || !price) return setLift(0)
    const down = price.offsetTop + y + UNDER_WORDS
    setLift(Math.max(0, Math.round(down - sheetTop)))
  }, [frameRef, sheetTop, y])
  useLayoutEffect(() => {
    if (lift === 0) return
    const { style } = document.documentElement
    style.setProperty('--pl-words-lift', `${lift}px`)
    return () => {
      style.removeProperty('--pl-words-lift')
    }
  }, [lift])
  return lift
}

function OpenDesk({
  frameRef,
  events,
  formatPrice,
  priceAxisWidth,
  tool,
  selected,
  written,
  isNew,
  count,
  onWrite,
}: DrawingDeskProps & {
  tool: DrawingTool | undefined
  selected: DrawingObject | undefined
  written: DrawingObject | undefined
  isNew: boolean
  /** How many drawings there are, to tell when one was made. */
  count: number
  onWrite: (writing: Writing | null) => void
}) {
  const { t } = useTranslation()
  const { chartRef, drawingStyleDefaults, drawingToolMode } = useChartConfig()
  const { applyTool, runCommand, updateDrawingStyleDefault } = useChartActions()
  const { focusedPair } = useMobileFocus()
  const bellOf = useLineBell(focusedPair)

  const [wordsY, setWordsY] = useState<number | null>(null)
  if (!written && wordsY !== null) setWordsY(null)
  const [sheetTop, setSheetTop] = useState(0)
  const lift = useWordsLift({ frameRef, sheetTop, y: wordsY })
  const rect = useFrameRect(frameRef, lift)
  const frame: PlacementFrame | null =
    rect && frameRef.current
      ? {
          width: rect.width,
          height: priceHeight(frameRef.current) + CHART_TIME_AXIS_HEIGHT,
          priceAxisWidth,
          timeAxisHeight: CHART_TIME_AXIS_HEIGHT,
        }
      : null

  const isPlacing = !written && tool !== undefined && tool.points !== BY_HAND
  const placing = usePlacing({
    chartRef,
    events,
    toolKey: isPlacing ? tool.key : null,
    frame,
  })

  // With a tool that stays, leaving after the first one is no cancelling.
  const key = tool?.key ?? null
  const [taken, setTaken] = useState({ key, count })
  if (taken.key !== key) setTaken({ key, count })

  const [words, setWords] = useState({ id: '', text: '' })
  if (written && words.id !== written.id) {
    setWords({ id: written.id, text: wordsOf(written, isNew) })
  } else if (!written && words.id !== '') setWords({ id: '', text: '' })
  const stopWriting = useCallback(() => onWrite(null), [onWrite])

  const leave = () => {
    if (tool) applyTool(null)
    else runCommand({ type: 'selectDrawing', payload: { id: null } })
  }

  const drawing = written ?? selected
  const color =
    !written && tool
      ? (drawingStyleDefaults[tool.tool]?.color ?? drawingHue(tool.tool))
      : (drawing?.color ?? drawingHue('line'))

  return createPortal(
    <div aria-label={t('mobile.drawing.placementLabel')} role="group">
      {rect && frame ? (
        <div
          className="pointer-events-none fixed z-[36] overflow-hidden"
          style={{
            ...hueVars(color),
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          }}
        >
          {written ? (
            <WordsOnChart
              chartRef={chartRef}
              drawing={written}
              events={events}
              key={written.id}
              onPlace={setWordsY}
              words={words.text}
            />
          ) : isPlacing && placing.cross ? (
            <Cross
              at={placing.cross}
              frame={frame}
              onTouch={(event) =>
                placing.moveTo({
                  x: event.clientX - rect.left,
                  y: event.clientY - rect.top,
                })
              }
              price={placing.next && formatPrice(placing.next.price)}
            />
          ) : null}
        </div>
      ) : null}

      <Sheet
        color={color}
        isTyping={written !== undefined}
        onPulledAway={leave}
        onTop={setSheetTop}
      >
        {written ? (
          <WordsFace
            chartRef={chartRef}
            drawing={written}
            events={events}
            isNew={isNew}
            key={written.id}
            onDone={stopWriting}
            onWords={(text) => setWords({ id: written.id, text })}
            words={words.text}
          />
        ) : tool ? (
          <PlaceFace
            formatPrice={formatPrice}
            hasDrawn={count > taken.count}
            keeps={drawingToolMode === 'sticky'}
            key={tool.key}
            onLeave={leave}
            placing={placing}
            tool={tool}
          />
        ) : selected ? (
          <StyleFace
            bell={bellOf(selected)}
            drawing={selected}
            formatPrice={formatPrice}
            key={selected.id}
            onDone={leave}
            onStyle={updateDrawingStyleDefault}
            onWrite={() => onWrite({ id: selected.id, isNew: false })}
            runCommand={runCommand}
          />
        ) : null}
      </Sheet>
    </div>,
    document.body,
  )
}

/** One sheet for all three, so it stays where it is when they take turns. */
function Sheet({
  color,
  isTyping,
  onPulledAway,
  onTop,
  children,
}: {
  color: string
  isTyping: boolean
  onPulledAway: () => void
  /** Where it begins while somebody types, in px from the top. */
  onTop: (top: number) => void
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const keyboard = useKeyboardInset(isTyping)
  const away = useRef(onPulledAway)
  away.current = onPulledAway

  // Layout, not its rectangle: it is on its way up at first.
  useLayoutEffect(() => {
    if (isTyping && ref.current) onTop(ref.current.offsetTop)
  }, [isTyping, keyboard, onTop])

  useEffect(() => {
    const sheet = ref.current
    if (!sheet || isTyping) return
    const drop = () => {
      sheet.style.transition = ''
      sheet.style.translate = ''
    }
    const stop = listenForPull(sheet, {
      onStart: () => {
        sheet.style.transition = 'none'
      },
      onPull: (by) => {
        sheet.style.translate = `0 ${by}px`
      },
      onEnd: (_, gone) => {
        drop()
        if (gone) away.current()
      },
    })
    return () => {
      stop()
      drop()
    }
  }, [isTyping])

  return (
    <section
      className="pl-placing draw-hue"
      data-typing={isTyping || undefined}
      ref={ref}
      style={{
        ...hueVars(color),
        ...(keyboard > 0 && { bottom: keyboard }),
      }}
    >
      <div aria-hidden className="pl-grip" />
      {children}
    </section>
  )
}

/**
 * The cross, and the finger that moves it. The finger may land anywhere on the
 * chart, and the chart may not have it, or it would pan under the cross.
 */
function Cross({
  at: { x, y },
  frame,
  price,
  onTouch,
}: {
  at: { x: number; y: number }
  frame: PlacementFrame
  price: string | null
  onTouch: (event: PointerEvent) => void
}) {
  return (
    <>
      <FingerMarks
        plotHeight={frame.height - frame.timeAxisHeight}
        plotWidth={frame.width - frame.priceAxisWidth}
        price={price}
        priceAxisWidth={frame.priceAxisWidth}
        time={null}
        x={x}
        y={y}
      />
      <span aria-hidden className="pl-draw-cross" style={{ left: x, top: y }} />
      <div
        className="pointer-events-auto absolute inset-0 touch-none"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          onTouch(event)
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            onTouch(event)
          }
        }}
      />
    </>
  )
}
