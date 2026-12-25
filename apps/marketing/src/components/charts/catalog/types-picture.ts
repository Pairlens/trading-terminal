// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The small pictures of /charts/chart-types. The library draws a price on the
// graphics card, which a build does not have, so these repeat what it does with
// the same candles. What it makes of the time comes from the library itself.
import { transformBarsForChartType } from '../../../../node_modules/@pairlens/fast-financial-charts/dist/esm/core/data/price-transforms.js'
import { COLOR, HOUSE } from '../look'
import { MIDDLE } from '../market'
import { BARS, SIZES, candlesOf, rangeOf, short, svg } from './picture'
import { growth, marksOf } from './growth'
import type {
  ChartBar,
  ChartType,
  PriceScaleMode,
} from '@pairlens/fast-financial-charts'
import type { Cells } from './shelves'

type Timeless = 'renko' | 'lineBreak' | 'kagi' | 'pointFigure'
/** How many of each fit into a picture: a small one, and a big or wide one. */
const FIT: Record<Timeless, readonly [number, number]> = {
  renko: [40, 84],
  lineBreak: [48, 96],
  kagi: [18, 36],
  pointFigure: [6, 11],
}
const TIMED = [44, 96] as const

const { rises, falls, line } = HOUSE

const filled = (color: string, d: string, more = '') =>
  d && `<path fill="${color}" d="${d}"${more}/>`
const drawn = (color: string, d: string, wide = 3, more = '') =>
  `<path fill="none" stroke="${color}" stroke-width="${wide}" stroke-linejoin="round" d="${d}"${more}/>`

function averaged(bars: ReadonlyArray<ChartBar>): Array<ChartBar> {
  const made: Array<ChartBar> = []
  for (const bar of bars) {
    const before = made.at(-1)
    const open = before
      ? (before.open + before.close) / 2
      : (bar.open + bar.close) / 2
    const close = (bar.open + bar.high + bar.low + bar.close) / 4
    made.push({
      ...bar,
      open,
      close,
      high: Math.max(bar.high, open, close),
      low: Math.min(bar.low, open, close),
    })
  }
  return made
}

export function typePicture(type: ChartType, cells: Cells): string {
  const size = SIZES[cells]
  const { width, height } = size
  const at = cells === 1 ? 0 : 1

  const timeless = type in FIT
  const bars = timeless
    ? transformBarsForChartType(BARS, type as Timeless).slice(
        -FIT[type as Timeless][at],
      )
    : (type === 'heikinAshi' ? averaged(BARS) : BARS).slice(-TIMED[at])

  const { low, high } = rangeOf(bars)
  const step = width / bars.length
  const x = (index: number) => (index + 0.5) * step
  const y = (price: number) => height - ((price - low) / (high - low)) * height
  const point = (index: number, price: number) =>
    `${short(x(index))} ${short(y(price))}`
  const along = (field: 'high' | 'low' | 'close') =>
    bars.map((bar, index) => point(index, bar[field])).join('L')
  /** A block for every bar, sorted by the colour it gets. */
  const blocks = (
    of: (bar: ChartBar, before: number) => [boolean, number, number],
  ) => {
    const paths = { rises: '', falls: '' }
    bars.forEach((bar, index) => {
      const [up, from, to] = of(bar, bars[index - 1]?.close ?? bar.open)
      const top = y(Math.max(from, to))
      const tall = Math.max(1, y(Math.min(from, to)) - top)
      const wide = step * 0.68
      paths[up ? 'rises' : 'falls'] +=
        `M${short(x(index) - wide / 2)} ${short(top)}h${short(wide)}v${short(tall)}h${short(-wide)}Z`
    })
    return filled(rises, paths.rises) + filled(falls, paths.falls)
  }

  const draw: Record<ChartType, () => string> = {
    candles: () => {
      const paths = candlesOf(bars, size)
      return filled(rises, paths.rises) + filled(falls, paths.falls)
    },
    heikinAshi: () => draw.candles(),
    renko: () => draw.candles(),
    lineBreak: () => draw.candles(),
    kagi: () => draw.candles(),
    pointFigure: () => draw.candles(),
    hollowCandles: () => {
      const wide = step * 0.68
      let outline = ''
      let wicks = ''
      bars.forEach((bar, index) => {
        if (bar.close < bar.open) return
        const [top, bottom] = [y(bar.close), y(bar.open)]
        const tall = Math.max(1, bottom - top)
        outline += `M${short(x(index) - wide / 2)} ${short(top)}h${short(wide)}v${short(tall)}h${short(-wide)}Z`
        wicks += `M${point(index, bar.high)}V${short(top)}M${short(x(index))} ${short(bottom)}V${short(y(bar.low))}`
      })
      const paths = candlesOf(bars, size)
      return (
        filled(falls, paths.falls) +
        drawn(rises, outline, 1.6) +
        drawn(rises, wicks, 1.6)
      )
    },
    bar: () => {
      const paths = { rises: '', falls: '' }
      bars.forEach((bar, index) => {
        const half = step * 0.38
        paths[bar.close >= bar.open ? 'rises' : 'falls'] +=
          `M${point(index, bar.high)}V${short(y(bar.low))}` +
          `M${short(x(index) - half)} ${short(y(bar.open))}h${short(half)}` +
          `M${short(x(index))} ${short(y(bar.close))}h${short(half)}`
      })
      return drawn(rises, paths.rises, 2) + drawn(falls, paths.falls, 2)
    },
    highLow: () =>
      blocks((bar, before) => [bar.close >= before, bar.low, bar.high]),
    line: () => drawn(line, `M${along('close')}`),
    area: () => {
      const id = `area-${cells}`
      return (
        `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${line}" stop-opacity=".55"/><stop offset="1" stop-color="${line}" stop-opacity=".04"/></linearGradient>` +
        `<path fill="url(#${id})" d="M${short(x(0))} ${height}L${along('close')}V${height}Z"/>` +
        draw.line()
      )
    },
    stepLine: () =>
      drawn(
        line,
        bars
          .map((bar, index) =>
            index
              ? `H${short(x(index))}V${short(y(bar.close))}`
              : `M${point(0, bar.close)}`,
          )
          .join(''),
      ),
    baseline: () => {
      const middle = (low + high) / 2
      const zero = short(y(middle))
      const closes = along('close')
      const shape = `M${short(x(0))} ${zero}L${closes}V${zero}Z`
      const half = (id: string, top: number, tall: number, color: string) =>
        `<clipPath id="${id}-${cells}"><path d="M0 ${short(top)}h${width}v${short(tall)}H0z"/></clipPath>` +
        `<g clip-path="url(#${id}-${cells})">${filled(color, shape, ' fill-opacity=".2"')}${drawn(color, `M${closes}`)}</g>`
      return (
        half('over', 0, y(middle), rises) +
        half('under', y(middle), height - y(middle), falls) +
        drawn(rises, `M0 ${zero}H${width}`, 1.5, ' stroke-dasharray="6 5"')
      )
    },
    hlcArea: () => {
      const lows = bars
        .map((bar, index) => point(index, bar.low))
        .reverse()
        .join('L')
      return (
        filled(line, `M${along('high')}L${lows}Z`, ' fill-opacity=".16"') +
        drawn(rises, `M${along('high')}`, 2) +
        drawn(falls, `M${along('low')}`, 2) +
        drawn(HOUSE.text, `M${along('close')}`, 3)
      )
    },
    histogram: () => blocks((bar) => [bar.close >= MIDDLE, MIDDLE, bar.close]),
    column: () =>
      blocks((bar, before) => [bar.close >= before, low, bar.close]),
  }
  return svg(`<g class="catalog-drawn">${draw[type]()}</g>`, cells)
}

/** A price that grew a lot, on one of the four scales. The numbers next to it
 * are what they differ in. */
export function scalePicture(mode: PriceScaleMode, cells: Cells): string {
  const { width, height } = SIZES[cells]
  const bars = growth()
  const { low, high } = rangeOf(bars)
  const log = mode === 'logarithmic'
  const floor = log ? Math.min(...bars.map((bar) => bar.low)) * 0.8 : 0
  const count = (price: number) => (log ? Math.log(price) : price)
  const y = (price: number) =>
    height -
    ((count(price) - count(floor)) / (count(high) - count(floor))) * height
  const lines = marksOf(mode, { low, high })
    .map(({ price, label }) => {
      const at = y(price)
      return (
        `<path stroke="${HOUSE.grid}" stroke-width="1.5" d="M0 ${short(at)}H${width}"/>` +
        `<text x="12" y="${short(at - 8)}" fill="${HOUSE.text}" font-size="${cells === 1 ? 19 : 22}">${label}</text>`
      )
    })
    .join('')
  const points = bars
    .map(
      (bar, index) =>
        `${short((index / (bars.length - 1)) * width)} ${short(y(bar.close))}`,
    )
    .join('L')
  return svg(
    `${lines}<g class="catalog-drawn">${drawn(COLOR.orange, `M${points}`, 4)}</g>`,
    cells,
  )
}
