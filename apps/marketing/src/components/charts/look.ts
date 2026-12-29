// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the charts on this page wear. The library takes its colours as plain
// values, so the ones of the site are repeated here from the design system.
import type {
  ChartThemeInput,
  ChartType,
} from '@pairlens/fast-financial-charts'

const TEXT = "'Hanken Grotesk Variable', system-ui, sans-serif"
const DISPLAY = "'Space Grotesk Variable', system-ui, sans-serif"
const MONO = "'JetBrains Mono Variable', ui-monospace, monospace"
const SERIF = "Georgia, 'Times New Roman', serif"

export const COLOR = {
  gold: '#ddb049',
  cyan: '#53cae1',
  magenta: '#d58be6',
  green: '#40c786',
  red: '#e94f55',
  white: '#edebe7',
  orange: '#ef852e',
  iris: '#929bf5',
} as const

/** What indicators and drawings are drawn in: light on a dark ground, dark on a
 * light or a coloured one. */
const LIGHT_INKS = [
  COLOR.gold,
  COLOR.cyan,
  COLOR.magenta,
  COLOR.orange,
  COLOR.iris,
  COLOR.white,
  COLOR.green,
  COLOR.red,
]
const DARK_INKS = [
  '#4b1d6b',
  '#123a8c',
  '#8c1322',
  '#0b4a30',
  '#14110d',
  '#5a3200',
  '#003f4d',
  '#6b0f4f',
]

export interface Look {
  ground: string
  text: string
  grid: string
  axis: string
  rises: string
  falls: string
  /** What a target and a stop are drawn in, when it is not those two. */
  gains?: string
  losses?: string
  /** A line, an area, a baseline. */
  line: string
  font: string
  inks: ReadonlyArray<string>
  /** The letters and corners of everything around the chart. The page's own
   * when they are left out. */
  letters?: string
  round?: string
}

export interface Outfit extends Look {
  name: string
  type: ChartType
  drawn: string
  corners: string
  weight: number
}

/** The charts of the page itself, on a dark panel. */
export const HOUSE: Look = {
  ground: '#110e0b',
  text: COLOR.white,
  grid: '#282521',
  axis: '#96918c',
  rises: COLOR.green,
  falls: COLOR.red,
  line: COLOR.green,
  font: MONO,
  inks: LIGHT_INKS,
}

/** The candles step back, so that what stands on them is what you see. */
export const QUIET: Look = {
  ...HOUSE,
  rises: '#8b857e',
  falls: '#4d4842',
  gains: HOUSE.rises,
  losses: HOUSE.falls,
}

export const OUTFITS: ReadonlyArray<Outfit> = [
  {
    name: 'A Sunday paper',
    type: 'line',
    drawn: 'a line',
    ground: '#fefdfa',
    text: '#14110d',
    grid: '#e2dccf',
    axis: '#5c554c',
    rises: '#14110d',
    falls: '#b3261e',
    line: '#14110d',
    font: SERIF,
    inks: DARK_INKS,
    letters: SERIF,
    round: '0px',
    corners: '0',
    weight: 700,
  },
  {
    name: 'A sweet shop',
    type: 'candles',
    drawn: 'candles',
    ground: '#d58be6',
    text: '#14110d',
    grid: '#c377d5',
    axis: '#14110d',
    rises: '#14110d',
    falls: '#8a2f9e',
    line: '#14110d',
    font: DISPLAY,
    inks: DARK_INKS,
    letters: DISPLAY,
    round: '22px',
    corners: '44px',
    weight: 700,
  },
  {
    name: 'A 1983 computer',
    type: 'hollowCandles',
    drawn: 'hollow candles',
    ground: '#04120a',
    text: '#5df29b',
    grid: '#0f3320',
    axis: '#46b877',
    rises: '#5df29b',
    falls: '#1f7a4a',
    line: '#5df29b',
    font: MONO,
    inks: ['#5df29b', '#c8ffde', '#2fb56c', '#9dffc9', '#e8fff2', '#46b877'],
    letters: MONO,
    round: '3px',
    corners: '6px',
    weight: 400,
  },
  {
    name: 'A swimming pool',
    type: 'area',
    drawn: 'an area',
    ground: '#53cae1',
    text: '#0d0c1c',
    grid: '#3fb6cd',
    axis: '#0d0c1c',
    rises: '#0d0c1c',
    falls: '#0f6a80',
    line: '#ffffff',
    font: TEXT,
    inks: DARK_INKS,
    letters: TEXT,
    round: '22px',
    corners: '70px 70px 14px 14px',
    weight: 700,
  },
  {
    name: 'A blueprint',
    type: 'stepLine',
    drawn: 'steps',
    ground: '#1d3fb8',
    text: '#ffffff',
    grid: '#3557cb',
    axis: '#c3d0ff',
    rises: '#ffffff',
    falls: '#8ea6ff',
    line: '#ffffff',
    font: MONO,
    inks: ['#ffffff', '#ffd76a', '#8ff0ff', '#ffb3c7', '#b9ffcf', '#c3d0ff'],
    letters: MONO,
    round: '0px',
    corners: '0',
    weight: 400,
  },
  {
    name: 'A private bank',
    type: 'baseline',
    drawn: 'a baseline',
    ground: '#0d0c1c',
    text: '#ddb049',
    grid: '#24223c',
    axis: '#a9966a',
    rises: '#ddb049',
    falls: '#6f6a94',
    line: '#ddb049',
    font: SERIF,
    inks: ['#f0d48a', '#9a93d8', '#ddb049', '#c9c5e8', '#b58a3c', '#f6f3ee'],
    letters: SERIF,
    round: '8px',
    corners: '14px',
    weight: 400,
  },
  {
    name: 'A traffic cone',
    type: 'bar',
    drawn: 'bars',
    ground: '#ef852e',
    text: '#14110d',
    grid: '#dc7420',
    axis: '#14110d',
    rises: '#14110d',
    falls: '#9c3300',
    line: '#14110d',
    font: DISPLAY,
    inks: DARK_INKS,
    letters: DISPLAY,
    round: '4px 18px 4px 4px',
    corners: '14px 90px 14px 14px',
    weight: 700,
  },
]

export const themeOf = (look: Look): ChartThemeInput => ({
  background: look.ground,
  axisBackground: look.ground,
  grid: look.grid,
  axisText: look.axis,
  axisLabelText: look.ground,
  upCandle: look.rises,
  downCandle: look.falls,
  drawingUp: look.gains ?? look.rises,
  drawingDown: look.losses ?? look.falls,
  crosshair: look.axis,
  selection: `${look.grid}66`,
  drawingHandle: look.text,
  hudBg: `${look.ground}ee`,
  hudText: look.text,
  fontFamilyMono: look.font,
  fontSizeAxis: 13,
  fontSizeHud: 13,
  indicator: {
    volume: { up: `${look.rises}55`, down: `${look.falls}55` },
    rsi: { guide: look.grid },
    oscillator: { zeroLine: look.grid },
    macd: {
      signal: look.inks[1],
      histogramUp: `${look.rises}88`,
      histogramDown: `${look.falls}88`,
      zeroLine: look.grid,
    },
    stochastic: { signal: look.inks[1], guide: look.grid },
    adx: { plusDI: look.rises, minusDI: look.falls, guide: look.grid },
    supertrend: { up: look.rises, down: look.falls },
    ichimoku: {
      tenkan: look.inks[1],
      kijun: look.inks[0],
      senkouA: look.rises,
      senkouB: look.falls,
      chikou: look.axis,
      cloudBullish: `${look.rises}33`,
      cloudBearish: `${look.falls}33`,
    },
  },
  layout: {
    priceAxisWidth: 66,
    timeAxisHeight: 26,
    gridRows: 4,
    gridColumns: 6,
    labelHeight: 20,
    labelRadius: 5,
    indicatorPanes: 'grow',
  },
})

/** Where a baseline chart changes colour, and into what. */
export const baselineOf = (look: Look, baseValue: number) => ({
  baseValue,
  topLineColor: look.rises,
  bottomLineColor: look.falls,
  topFillColor: `${look.rises}33`,
  bottomFillColor: `${look.falls}33`,
  lineWidth: 2,
})

/** `#rrggbb`, taken apart into light. */
const channels = (hex: string) =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
const brightness = (hex: string) => {
  const [r, g, b] = channels(hex).map((value) => {
    const share = value / 255
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** How well one colour can be read on the other: 1 not at all, 21 the best. */
export function contrast(one: string, other: string): number {
  const [low, high] = [brightness(one), brightness(other)].sort((a, b) => a - b)
  return (high + 0.05) / (low + 0.05)
}
export const blend = (from: string, to: string, share: number) => {
  const other = channels(to)
  return `#${channels(from)
    .map((value, at) => Math.round(value + (other[at] - value) * share))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`
}

/** The same look on a ground somebody picked. Everything that has to be read on
 * it is chosen again. */
export function onGround(look: Look, ground: string): Look {
  const dark = contrast(COLOR.white, ground) > contrast('#14110d', ground)
  const text = dark ? COLOR.white : '#14110d'
  return {
    ...look,
    ground,
    text,
    grid: blend(ground, text, 0.12),
    axis: blend(ground, text, 0.72),
    inks: dark ? LIGHT_INKS : DARK_INKS,
  }
}
