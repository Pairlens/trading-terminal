// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The small pictures of the pages under /charts, drawn by the library itself
// while the site is built (./paper.ts). Every one shows the same candles of the
// same made-up market, so only what an indicator or a tool adds to them
// differs. The candles are in the page once.
import { createDefaultDrawingRegistry } from '@pairlens/fast-financial-charts/drawings'
import { createDefaultIndicatorRegistry } from '@pairlens/fast-financial-charts/indicators'
import { resolveTheme } from '@pairlens/fast-financial-charts/theme'
import { HOUSE, QUIET, themeOf } from '../look'
import { MINUTE, SERIES, makeBars } from '../market'
import { Paper } from './paper'
import type {
  ChartBar,
  DrawingObject,
  IndicatorValuePoint,
} from '@pairlens/fast-financial-charts'
import type { Indicator } from '../play/indicators'
import type { Scene } from './scenes'
import type { Cells } from './shelves'

/** A picture as big as its card, which is one, two or four cells. */
interface Size {
  width: number
  height: number
}
export const SIZES: Record<Cells, Size> = {
  1: { width: 320, height: 208 },
  2: { width: 660, height: 208 },
  4: { width: 660, height: 530 },
}
/** Lines and letters are a little bigger than on the running chart, because a
 * picture is looked at from further away. */
const LINES = 1.5
const LETTERS = 1.25
/** A drawing grows as a whole, so that its words stay on their ground. */
const LARGER = 1.25
/** Room over and under the candles for the letters of a drawing. */
const ROOM = 27
/** What the card around the picture is painted in (`--ink`). */
const PLATE = '#14110d'

const LINE = '#2c2824'
const THEME = resolveTheme({
  ...themeOf(HOUSE),
  layout: { ...themeOf(HOUSE).layout, indicatorTitles: false },
})

export const BARS = makeBars(900)
const PADDING = 0.05

const seen = ({ from, bars }: Scene) =>
  BARS.slice(BARS.length - from, BARS.length - from + bars)
const nameOf = ({ from, bars }: Scene) => `bars-${from}-${bars}`
export function rangeOf(bars: ReadonlyArray<ChartBar>) {
  const low = Math.min(...bars.map((bar) => bar.low))
  const high = Math.max(...bars.map((bar) => bar.high))
  // The library leaves this much room over and under the candles.
  const room = (high - low) * PADDING
  return { low: low - room, high: high + room }
}

export const short = (value: number) => String(Math.round(value * 10) / 10)

/** Paths for the candles that rise and the ones that fall, a body and a wick
 * each, as shapes that may be squeezed. */
export function candlesOf(
  bars: ReadonlyArray<ChartBar>,
  { width, height }: Size,
  { low, high } = rangeOf(bars),
) {
  const step = width / bars.length
  const body = step * 0.68
  const wick = Math.max(1, step * 0.16)
  const y = (price: number) => height - ((price - low) / (high - low)) * height
  const box = (x: number, top: number, wide: number, tall: number) =>
    `M${short(x)} ${short(top)}h${short(wide)}v${short(tall)}h${short(-wide)}Z`
  const paths = { rises: '', falls: '' }
  bars.forEach((bar, at) => {
    const middle = (at + 0.5) * step
    const top = y(Math.max(bar.open, bar.close))
    const bottom = y(Math.min(bar.open, bar.close))
    paths[bar.close >= bar.open ? 'rises' : 'falls'] +=
      box(middle - body / 2, top, body, Math.max(1, bottom - top)) +
      box(middle - wick / 2, y(bar.high), wick, y(bar.low) - y(bar.high))
  })
  return paths
}

/** The candles of every picture of a scene, for the page to hold once. */
export function symbolOf(scene: Scene): string {
  const size = SIZES[4]
  const { rises, falls } = candlesOf(seen(scene), size)
  return `<symbol id="${nameOf(scene)}" viewBox="0 0 ${size.width} ${size.height}" preserveAspectRatio="none"><path fill="${QUIET.rises}" d="${rises}"/><path fill="${QUIET.falls}" d="${falls}"/></symbol>`
}
const candles = (scene: Scene, width: number, height: number, y = 0) =>
  `<use href="#${nameOf(scene)}"${y ? ` y="${short(y)}"` : ''} width="${width}" height="${short(height)}"/>`

const indicators = createDefaultIndicatorRegistry()
const drawings = createDefaultDrawingRegistry()

/** Where the price ends and an indicator with a place of its own begins. */
const SPLIT = 0.5

/** One indicator on the candles, or in its own pane under them. */
export function indicatorPicture(
  { type, pane, dials }: Indicator,
  color: string,
  scene: Scene,
  cells: Cells,
): string {
  const { width, height } = SIZES[cells]
  const definition = indicators.get(type)
  if (!definition) throw new Error(`The library has no ${type}`)
  const params = Object.fromEntries(dials.map(({ key, start }) => [key, start]))
  const own = pane === 'separate'
  const top = own ? height * SPLIT : 0
  const room = height - top
  // Only an indicator of somebody's own may take its time.
  const values = definition.compute({
    bars: BARS,
    params,
    timeframeMs: MINUTE,
  }) as Array<IndicatorValuePoint>
  const { low, high } = rangeOf(seen(scene))
  const paper = new Paper(width, room, LINES, LETTERS)
  paper.draw((ctx) =>
    definition.presenter({
      ctx,
      width,
      height: own ? room - 14 : room,
      viewport: {
        startIndex: BARS.length - scene.from,
        endIndex: BARS.length - scene.from + scene.bars - 1,
      },
      bars: BARS,
      values,
      indicator: {
        id: type,
        type,
        seriesId: SERIES,
        pane,
        params,
        color,
        visible: true,
      },
      compareMode: 'price',
      theme: THEME,
      priceToY: (price) => room - ((price - low) / (high - low)) * room,
    }),
  )
  const drawn = String(paper)
  if (!drawn.includes('<path')) throw new Error(`Nothing to see of ${type}`)
  return svg(
    candles(scene, width, own ? height * (SPLIT - 0.04) : height) +
      (own
        ? `<path fill="${LINE}" d="M0 ${top}h${width}v1.5h${-width}z"/>`
        : '') +
      `<g class="catalog-drawn"${own ? ` transform="translate(0 ${top + 9})"` : ''}>${drawn}</g>`,
    cells,
  )
}

/** One drawing on the candles. */
export function drawingPicture(
  drawing: DrawingObject,
  scene: Scene,
  cells: Cells,
): string {
  const size = SIZES[cells]
  const [width, height] = [size.width / LARGER, size.height / LARGER]
  const tall = size.height - 2 * ROOM
  const bars = seen(scene)
  const { low, high } = rangeOf(bars)
  const definition = drawings.get(drawing.type)
  if (!definition) throw new Error(`The library has no ${drawing.type}`)
  const paper = new Paper(width, height, LINES / LARGER)
  paper.draw((ctx) =>
    definition.render({
      ctx,
      theme: { ...THEME, background: PLATE, hudBg: PLATE },
      drawing,
      width,
      height,
      bars: BARS,
      toX: (ts) => ((ts - bars[0].ts) / MINUTE + 0.5) * (width / bars.length),
      toY: (price) =>
        (size.height - ROOM - ((price - low) / (high - low)) * tall) / LARGER,
    }),
  )
  return svg(
    `${candles(scene, size.width, tall, ROOM)}<g class="catalog-drawn" transform="scale(${LARGER})">${paper}</g>`,
    cells,
  )
}

export function svg(inside: string, cells: Cells) {
  const { width, height } = SIZES[cells]
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inside}</svg>`
}
