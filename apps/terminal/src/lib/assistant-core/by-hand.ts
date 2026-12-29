// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the assistant puts on a chart, put there by hand: a line that is
 * suddenly there tells nobody whose it is.
 *
 * It is on the chart at once and in full. The chart only paints it bit by bit,
 * as far as the hand has come.
 */
import type {
  Chart,
  ChartCommandResult,
  DrawingObject,
  DrawingPlace,
  IndicatorInstanceInput,
} from '@pairlens/fast-financial-charts/types'
import type { ChartServiceHandle } from './chart-service'
import type { HandJob } from '@/lib/motion/drawing-hand'
import { newAssistantId } from '@/lib/drawings/words'
import { canDrawByHand, drawByHand } from '@/lib/motion/drawing-hand'
import { stepAsideFor } from '@/lib/assistant-core/step-aside'

const LINE_MS = 850
const SHAPE_MS = 1150
const LEVELS_MS = 1500
const INDICATOR_MS = 1300
const LETTER_MS = 48
const MOST_WORDS_MS = 1900

/** A script in Python may have to start Python first. */
const COMPUTE_MS = 25_000

const SHAPES = new Set<DrawingObject['type']>([
  'rectangle',
  'rotated-rectangle',
  'circle',
  'ellipse',
  'polyline',
  'path',
])

function msFor(drawing: DrawingObject): number {
  if (drawing.type === 'text' || drawing.type === 'callout') {
    return Math.min(MOST_WORDS_MS, 350 + drawing.content.length * LETTER_MS)
  }
  if (drawing.type === 'fibonacci') return LEVELS_MS
  return SHAPES.has(drawing.type) ? SHAPE_MS : LINE_MS
}

const penOf = ({ result }: ChartCommandResult) =>
  (result as { pen?: { x: number; y: number } | null } | undefined)?.pen ?? null

/** Shows part of something on this chart, and says where on the page. */
const showing =
  (handle: ChartServiceHandle, id: string): HandJob['show'] =>
  (share) => {
    const chart = handle.chartRef.current
    if (!chart) return null
    const pen = penOf(
      chart.executeCommand({ type: 'showPartDrawn', payload: { id, share } }),
    )
    const paper = handle
      .getElement?.()
      ?.querySelector('[data-chart-layer]')
      ?.getBoundingClientRect()
    return pen && paper ? { x: paper.left + pen.x, y: paper.top + pen.y } : null
  }

function draw(handle: ChartServiceHandle, id: string, how: Partial<HandJob>) {
  const surface = handle.getElement?.()
  if (surface) stepAsideFor(surface)
  drawByHand({
    ms: LINE_MS,
    ...how,
    show: showing(handle, id),
    surface: () =>
      handle.chartRef.current ? (handle.getElement?.() ?? null) : null,
  })
}

const canWatch = (handle: ChartServiceHandle): boolean =>
  canDrawByHand() && Boolean(handle.chartRef.current && handle.getElement?.())

/** Between the last letter and the price axis. */
const EDGE = 8

/**
 * A note about the last candles has little room before the price axis. Words
 * that would end behind it begin further to the left.
 */
function add(chart: Chart, drawing: DrawingObject): void {
  chart.executeCommand({ type: 'addDrawing', payload: drawing })
  if (drawing.type !== 'text') return
  const place = chart.executeCommand({
    type: 'getDrawingPlace',
    payload: { id: drawing.id },
  }).result as DrawingPlace | null
  const from = chart.timeToCoordinate(drawing.point.ts)
  if (!place?.box || !place.words || from === null) return
  const { box, words } = place
  const over = words.x + words.width - (box.x + box.width)
  if (over < 1) return
  const ts = chart.coordinateToTime(Math.max(0, from - over - EDGE))
  if (ts === null) return
  // Taken back and not moved, so that one undo takes it off.
  const moved: DrawingObject = {
    ...drawing,
    point: { ...drawing.point, ts },
  }
  chart.executeCommand({ type: 'undo' })
  chart.executeCommand({ type: 'addDrawing', payload: moved })
}

export function addDrawingsByHand(
  handle: ChartServiceHandle,
  drawings: ReadonlyArray<DrawingObject>,
): void {
  const chart = handle.chartRef.current
  if (!chart) return
  const watched = canWatch(handle)
  for (const drawing of drawings) {
    if (watched) showing(handle, drawing.id)(0)
    add(chart, drawing)
    if (!watched) continue
    draw(handle, drawing.id, {
      ms: msFor(drawing),
      writes: drawing.type === 'text' || drawing.type === 'callout',
    })
  }
}

export function addIndicatorByHand(
  handle: ChartServiceHandle,
  indicator: IndicatorInstanceInput,
): void {
  const chart = handle.chartRef.current
  if (!chart || !canWatch(handle)) {
    handle.addIndicator(indicator)
    return
  }
  const id = newAssistantId()
  showing(handle, id)(0)

  // Nothing to draw before its values are there.
  const start = () => {
    stop()
    clearTimeout(timer)
    draw(handle, id, { ms: INDICATOR_MS })
  }
  const stop = chart.subscribe((event) => {
    if (event.type !== 'indicatorComputeComplete') return
    if (event.payload.indicatorId === id) start()
  })
  const timer = setTimeout(start, COMPUTE_MS)
  handle.addIndicator({ ...indicator, id })
}
