// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A desk drawn small, from its own layout.
 *
 * Every column and cell sits where the layout puts it, and every pane is drawn
 * as what it looks like from across the room: candles for a chart, two stacks
 * of bars for an order book, a button at the bottom of a ticket. One pane is
 * loud, in the colour of what the desk trades; the rest stays quiet. So a wall
 * of fifty desks can be read by shape and colour before a single name is.
 *
 * Pure geometry: numbers in, path strings out. `components/workspace-store/
 * desk-drawing.tsx` paints them.
 */
import { DESK_CANDLES } from './desk-candles'
import type { TerminalLayout } from '@/lib/layout/types'

/** How a pane looks from far away. */
export type PaneShape =
  | 'chart'
  | 'book'
  | 'ticket'
  | 'grid'
  | 'text'
  | 'site'
  | 'gauge'
  | 'columns'
  | 'bars'
  | 'rows'

const SHAPES: Record<Exclude<PaneShape, 'rows'>, ReadonlyArray<string>> = {
  chart: ['chart', 'prediction-chart'],
  book: ['orderbook', 'level-1', 'nft-book', 'depth'],
  ticket: [
    'trade-entry',
    'nft-ticket',
    'basket-ticket',
    'manage-liquidity',
    'route-bridge',
    'position-size',
  ],
  grid: [
    'heatmap',
    'pool-map',
    'funding-matrix',
    'event-board',
    'nft-items',
    'nft-collections',
    'liquidity-heatmap',
    'crypto-updown',
    'correlation',
  ],
  text: [
    'news',
    'symbol-news',
    'social',
    'company',
    'event-brief',
    'pair-dossier',
    'resolving-soon',
    'what-moved-it',
    'insider-activity',
    'notes',
  ],
  site: ['web'],
  gauge: [
    'fear-greed',
    'market-pulse',
    'session',
    'session-clock',
    'risk',
    'margin-health',
    'risk-controls',
    'event-header',
    'nft-overview',
    'nft-collection-header',
    'portfolio',
    'meme-token-stats',
    'pool-stats',
    'fee-accrual',
    'lp-position',
    'your-position',
    'pool-detail',
    'pair-info',
  ],
  columns: [
    'funding-belt',
    'liquidity-flow',
    'meme-flow',
    'liquidation-map',
    'data-log',
    'seasonality',
    'expected-move',
  ],
  bars: [
    'open-interest',
    'basis-monitor',
    'venue-ladder',
    'multi-price',
    'timeframes',
    'big-trades',
    'outcome-ladder',
    'chain-ladder',
    'movers',
    'sector-tape',
    'odds-movers',
    'funding-extremes',
    'nft-traits',
    'nft-movers',
    'route',
  ],
}

const SHAPE_OF = new Map<string, PaneShape>(
  Object.entries(SHAPES).flatMap(([shape, types]) =>
    types.map((type) => [type, shape as PaneShape] as const),
  ),
)

/** Anything not named above, a plugin's own pane included, is a list. */
export function paneShape(type: string | undefined): PaneShape {
  return (type && SHAPE_OF.get(type)) || 'rows'
}

/** One path of a pane. Up and down are the book's and the ticket's own hues. */
export type DrawnMark = {
  d: string
  tone: 'ink' | 'up' | 'down'
  opacity?: number
}

export type DrawnPane = {
  x: number
  y: number
  width: number
  height: number
  radius: number
  /** The one in the desk's colour. */
  loud: boolean
  /** Every pane stacked in this cell, first on top. */
  types: Array<string>
  marks: Array<DrawnMark>
}

export type DeskDrawingOptions = {
  width: number
  height: number
  /** How thick the marks are; 1 is a card 300 wide. */
  scale?: number
  gap?: number
  /** Room kept at the top of each pane for its name, in drawing units. */
  titleRoom?: number
  /** Same desk, same drawing, on every render and every machine. */
  seed?: string
}

const n1 = (value: number) => Math.round(value * 10) / 10

/** A rounded box, as a path so a whole pane is one element. */
function box(x: number, y: number, w: number, h: number, r: number): string {
  const width = Math.max(w, 1)
  const height = Math.max(h, 1)
  const c = Math.min(r, width / 2, height / 2)
  const across = n1(width - 2 * c)
  const down = n1(height - 2 * c)
  const arc = (dx: number, dy: number) =>
    `a${n1(c)} ${n1(c)} 0 0 1 ${n1(dx)} ${n1(dy)}`
  return `M${n1(x + c)} ${n1(y)}h${across}${arc(c, c)}v${down}${arc(-c, c)}h${-across}${arc(-c, -c)}v${-down}${arc(c, -c)}z`
}

function dot(cx: number, cy: number, r: number): string {
  return box(cx - r, cy - r, r * 2, r * 2, r)
}

/** A small stable hash: the drawing must not reshuffle between renders. */
function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  // Without this last mix, neighbours ("a1", "a2") land next to each other.
  h ^= h >>> 15
  h = Math.imul(h, 2246822507)
  h ^= h >>> 13
  return h >>> 0
}

type Area = { x: number; y: number; w: number; h: number; s: number }
type Noise = (i: number) => number

function drawChart({ x, y, w, h, s }: Area, noise: Noise): Array<DrawnMark> {
  const count = Math.min(
    DESK_CANDLES.length,
    Math.max(4, Math.floor(w / (7 * s))),
  )
  const from = Math.floor(noise(0) * (DESK_CANDLES.length - count))
  const candles = DESK_CANDLES.slice(from, from + count)
  const low = Math.min(...candles.map((c) => c[2]))
  const high = Math.max(...candles.map((c) => c[1]))
  const at = (price: number) =>
    y + ((high - price) / Math.max(high - low, 1)) * h
  const body = 4 * s
  let d = ''
  candles.forEach(([open, top, bottom, close], i) => {
    const left = x + i * (w / count) + 1
    const a = at(Math.max(open, close))
    const b = at(Math.min(open, close))
    const wick = left + body / 2 - s / 2
    d += `M${n1(left)} ${n1(a)}h${n1(body)}v${n1(Math.max(b - a, 1.5))}h${n1(-body)}z`
    d += `M${n1(wick)} ${n1(at(top))}h${n1(s)}V${n1(at(bottom))}h${n1(-s)}z`
  })
  return [{ d, tone: 'ink' }]
}

function drawBook({ x, y, w, h, s }: Area, noise: Noise): Array<DrawnMark> {
  const count = Math.max(2, Math.floor(h / (6.5 * s)))
  const middle = Math.floor(count / 2)
  const step = h / count
  let asks = ''
  let bids = ''
  for (let i = 0; i < count; i++) {
    const bid = i >= middle
    const away = bid ? i - middle + 1 : middle - i
    const width =
      w *
      Math.min(1, 0.22 + (away / Math.max(middle, 1)) * 0.6 + noise(i) * 0.15)
    const bar = box(x, y + i * step, width, 3.6 * s, 1.8 * s)
    if (bid) bids += bar
    else asks += bar
  }
  return [
    { d: asks, tone: 'down' },
    { d: bids, tone: 'up' },
  ]
}

function drawTicket({ x, y, w, h, s }: Area): Array<DrawnMark> {
  const button = Math.min(13 * s, h * 0.34)
  let d = ''
  if (h > 26 * s) {
    d += box(x, y, w * 0.46, 5 * s, 2.5 * s)
    d += box(x, y + 10 * s, w * 0.7, 3 * s, 1.5 * s)
  }
  if (h > 52 * s) d += box(x, y + 19 * s, w, 14 * s, 4 * s)
  return [
    { d, tone: 'ink' },
    { d: box(x, y + h - button, w, button, 4 * s), tone: 'up' },
  ]
}

function drawGrid({ x, y, w, h, s }: Area, noise: Noise): Array<DrawnMark> {
  const across = Math.max(2, Math.round(w / (24 * s)))
  const down = Math.max(2, Math.round(h / (18 * s)))
  const cw = (w + 3 * s) / across
  const ch = (h + 3 * s) / down
  // Four strengths, so a grid of fifty tiles is four paths.
  const levels = [0.32, 0.52, 0.76, 1]
  const paths = levels.map(() => '')
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < down; j++) {
      const level = Math.min(3, Math.floor(noise(i * 7 + j) * 4))
      paths[level] += box(x + i * cw, y + j * ch, cw - 3 * s, ch - 3 * s, 3 * s)
    }
  }
  return paths.map((d, i) => ({ d, tone: 'ink', opacity: levels[i] }))
}

function drawText({ x, y, w, h, s }: Area, noise: Noise): Array<DrawnMark> {
  let d = ''
  for (let at = 0, i = 0; at < h - 4 * s; at += 17 * s, i++) {
    d += box(x, y + at, w * (0.7 + noise(i) * 0.3), 3.4 * s, 1.7 * s)
    if (at + 6 * s < h - 3 * s) {
      d += box(
        x,
        y + at + 6 * s,
        w * (0.35 + noise(i + 50) * 0.3),
        3.4 * s,
        1.7 * s,
      )
    }
  }
  return [{ d, tone: 'ink' }]
}

/** A page in a window of its own: the address, then what people posted. */
function drawSite({ x, y, w, h, s }: Area, noise: Noise): Array<DrawnMark> {
  const marks: Array<DrawnMark> = [
    { d: box(x, y, w, 8 * s, 4 * s), tone: 'ink', opacity: 0.4 },
  ]
  let d = dot(x + 4 * s, y + 4 * s, 2 * s)
  let pictures = ''
  const left = x + 11 * s
  const room = w - 11 * s
  for (let at = 15 * s, i = 0; at < h - 9 * s; i++) {
    d += dot(x + 3.4 * s, y + at + 3.4 * s, 3.4 * s)
    d += box(left, y + at, room * (0.35 + noise(i) * 0.2), 3 * s, 1.5 * s)
    d += box(left, y + at + 5.6 * s, room, 3 * s, 1.5 * s)
    at += 13 * s
    const tall = Math.min(room * 0.5, 34 * s)
    if (i % 2 === 0 && at + tall < h) {
      pictures += box(left, y + at, room, tall, 3 * s)
      at += tall + 6 * s
    }
  }
  if (pictures) marks.push({ d: pictures, tone: 'ink', opacity: 0.55 })
  return [...marks, { d, tone: 'ink' }]
}

function drawGauge({ x, y, w, h, s }: Area, noise: Noise): Array<DrawnMark> {
  let d = box(x, y, Math.min(w * 0.52, 60 * s), Math.min(11 * s, h), 3 * s)
  const marks: Array<DrawnMark> = []
  if (h > 20 * s) {
    marks.push({
      d: box(x, y + 17 * s, w, 4 * s, 2 * s),
      tone: 'ink',
      opacity: 0.4,
    })
    d += box(x, y + 17 * s, w * (0.25 + noise(1) * 0.5), 4 * s, 2 * s)
  }
  for (let at = 28 * s; at < h - 4 * s; at += 9 * s) {
    d += box(x, y + at, w * 0.3, 3 * s, 1.5 * s)
    d += box(x + w * 0.78, y + at, w * 0.22, 3 * s, 1.5 * s)
  }
  return [...marks, { d, tone: 'ink' }]
}

function drawColumns({ x, y, w, h, s }: Area, noise: Noise): Array<DrawnMark> {
  const count = Math.max(4, Math.floor(w / (7 * s)))
  let d = ''
  for (let i = 0; i < count; i++) {
    const tall = h * (0.2 + 0.8 * noise(i))
    d += box(x + (i * w) / count, y + h - tall, 4.4 * s, tall, 1.6 * s)
  }
  return [{ d, tone: 'ink' }]
}

function drawBars({ x, y, w, h, s }: Area): Array<DrawnMark> {
  const count = Math.max(2, Math.floor(h / (8 * s)))
  let d = ''
  for (let i = 0; i < count; i++) {
    const width = Math.max(6 * s, w * (1 - i / (count + 1.2)))
    d += box(x, y + i * 8 * s, width, 4.8 * s, 2.4 * s)
  }
  return [{ d, tone: 'ink' }]
}

function drawRows({ x, y, w, h, s }: Area, noise: Noise): Array<DrawnMark> {
  const count = Math.max(1, Math.floor(h / (9 * s)))
  let d = ''
  for (let i = 0; i < count; i++) {
    const at = y + i * 9 * s
    d += dot(x + 2.6 * s, at + 2.6 * s, 2.6 * s)
    d += box(
      x + 8 * s,
      at + s,
      (w - 8 * s) * (0.28 + noise(i) * 0.22),
      3.2 * s,
      1.6 * s,
    )
    d += box(x + w - w * 0.2, at + s, w * 0.2, 3.2 * s, 1.6 * s)
  }
  return [{ d, tone: 'ink' }]
}

const DRAW: Record<PaneShape, (area: Area, noise: Noise) => Array<DrawnMark>> =
  {
    chart: drawChart,
    book: drawBook,
    ticket: drawTicket,
    grid: drawGrid,
    text: drawText,
    site: drawSite,
    gauge: drawGauge,
    columns: drawColumns,
    bars: drawBars,
    rows: drawRows,
  }

/** One pane by itself, in a box of its own size. */
export function drawPane(
  type: string,
  { width, height, scale: s = 1 }: DeskDrawingOptions,
  seed = '',
): Array<DrawnMark> {
  const pad = 8 * s
  const area: Area = {
    x: pad,
    y: pad,
    w: width - 2 * pad,
    h: height - 2 * pad,
    s,
  }
  if (area.w < 10 * s || area.h < 7 * s) return []
  const key = `${seed}/${type}`
  return DRAW[paneShape(type)](area, (i) => (hash(`${key}/${i}`) % 1000) / 1000)
}

const share = (value: number | undefined) =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : 1

/**
 * Lay the desk out in `width` x `height` and draw every pane.
 *
 * Tolerates a layout with holes in it: the store lists desks other people
 * wrote, and a malformed one draws less rather than taking the page down.
 */
export function drawDesk(
  layout: TerminalLayout,
  {
    width,
    height,
    scale: s = 1,
    gap = 4,
    titleRoom = 0,
    seed = '',
  }: DeskDrawingOptions,
): Array<DrawnPane> {
  const columns = (layout.columns ?? []).filter(
    (column) => (column.cells ?? []).length > 0,
  )
  const totalWidth = columns.reduce((sum, c) => sum + share(c.widthPercent), 0)
  const roomX = width - gap * (columns.length - 1)
  const panes: Array<DrawnPane> = []

  let x = 0
  for (const column of columns) {
    const w = (roomX * share(column.widthPercent)) / totalWidth
    const totalHeight = column.cells.reduce(
      (sum, cell) => sum + share(cell.heightPercent),
      0,
    )
    const roomY = height - gap * (column.cells.length - 1)
    let y = 0
    for (const cell of column.cells) {
      const h = (roomY * share(cell.heightPercent)) / totalHeight
      panes.push({
        x: n1(x),
        y: n1(y),
        width: n1(w),
        height: n1(h),
        radius: n1(Math.min(6 * s, h / 2)),
        loud: false,
        types: (cell.panes ?? []).flatMap((pane) =>
          pane?.type ? [pane.type] : [],
        ),
        marks: [],
      })
      y += h + gap
    }
    x += w + gap
  }

  const loud =
    panes.find((pane) => paneShape(pane.types[0]) === 'chart') ??
    panes.reduce<DrawnPane | undefined>(
      (best, pane) =>
        !best || pane.width * pane.height > best.width * best.height
          ? pane
          : best,
      undefined,
    )
  if (loud) loud.loud = true

  const pad = 8 * s
  panes.forEach((pane, index) => {
    let top = pad
    if (titleRoom > 0) {
      top += titleRoom
    } else if (pane.types.length > 1 && pane.height > 40 * s) {
      // A stack of panes shows its tabs.
      const tabs = Math.min(
        pane.types.length,
        Math.floor((pane.width - pad) / (17 * s)),
      )
      let d = ''
      for (let i = 0; i < tabs; i++) {
        d += box(
          pane.x + pad + i * 17 * s,
          pane.y + 7 * s,
          13 * s,
          3.4 * s,
          1.7 * s,
        )
      }
      pane.marks.push({ d, tone: 'ink' })
      top += 9 * s
    }
    const area: Area = {
      x: pane.x + pad,
      y: pane.y + top,
      w: pane.width - 2 * pad,
      h: pane.height - top - pad,
      s,
    }
    if (area.w < 10 * s || area.h < 7 * s) return
    const shape = paneShape(pane.types[0])
    const key = `${seed}/${index}/${pane.types[0] ?? ''}`
    pane.marks.push(
      ...DRAW[shape](area, (i) => (hash(`${key}/${i}`) % 1000) / 1000),
    )
  })

  return panes
}
