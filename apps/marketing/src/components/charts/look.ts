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
} as const

export interface Look {
  ground: string
  text: string
  grid: string
  axis: string
  rises: string
  falls: string
  /** A line, an area, a baseline. */
  line: string
  font: string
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
    corners: '70px 70px 14px 14px',
    weight: 700,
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
    corners: '14px 90px 14px 14px',
    weight: 700,
  },
]

export const themeOf = (look: Look): ChartThemeInput => ({
  background: look.ground,
  axisBackground: look.ground,
  grid: look.grid,
  axisText: look.axis,
  upCandle: look.rises,
  downCandle: look.falls,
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
  },
  layout: {
    priceAxisWidth: 66,
    timeAxisHeight: 26,
    gridRows: 4,
    gridColumns: 6,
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
