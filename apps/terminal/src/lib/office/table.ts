// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A table of data and the chart that goes with it, before anybody decided
 * whether it becomes a CSV file, a sheet, or a chart in a document.
 */

/** What a column holds, which is how a program should show it. */
export type Is =
  | 'text'
  | 'number'
  | 'price'
  /** In points: 12.5 is 12.5%. Written with its sign. */
  | 'percent'
  /** The same, of a whole. No sign. */
  | 'share'
  /** Milliseconds. A day, or a moment of it. */
  | 'day'
  | 'time'

export type Cell = string | number | null

export type DataColumn = { name: string; is: Is }

export type DataTable = {
  title: string
  columns: Array<DataColumn>
  rows: Array<Array<Cell>>
  chart?: DataChart
  /** A map of its figures: the columns from here on, green and red. */
  heat?: { from: number; to: number; most: number }
}

/** One line, or one colour of bars: a column of the table. */
export type DataSeries = {
  column: number
  /** `1E8E5A`. The next one of the palette when there is none. */
  color?: string
  /** A level or a forecast, not something that was measured. */
  dashed?: boolean
  width?: number
}

export type DataChart = {
  kind:
    | 'line'
    | 'area'
    /** Standing up, or lying down with the names beside them. */
    | 'columns'
    | 'bars'
    | 'stack'
    /** Two figures of each: `along` is across, the one series is up. */
    | 'dots'
    /** From the first figure to the last one, step by step. */
    | 'steps'
  /** The column with the names or the days. */
  along: number
  series: Array<DataSeries>
  /** What each dot is called. */
  names?: number
  /** Green above zero and red under it. */
  signed?: boolean
  /** Rows in a colour of their own: the one it is about, a forecast. */
  colors?: Record<number, string>
  /** Bars of several series in one place, where only one of them has any. */
  over?: boolean
  /** Write the figure on each bar. */
  labels?: boolean
  /** A scale around the figures, for prices that never come near zero. */
  close?: boolean
  /** `M`, for an axis of millions. */
  million?: string
  /** What the axes count, where the title does not say it. */
  across?: string
  up?: string
}

/** The colours of print, and of every office program: dark on white. */
export const INK = '231E19'
export const QUIET = '69625B'
export const RULE = 'D9D4CC'
export const WASH = 'F3F0EB'
export const UP = '008C53'
export const DOWN = 'C4303B'
/** The strongest ground of a map, light enough to read a figure on. */
export const HEAT = { up: '8FD0AE', down: 'EDA3A5' } as const
export const SERIES = ['008AA0', 'BF5900', '6A70C6', '9D7200', 'A059B0']

const DAY = 86_400_000

/** A colour on its way from white, for a cell of a map in a document. */
export function heatOf(value: number, most: number): string {
  const strength = Math.min(1, Math.abs(value) / most)
  const full = value < 0 ? HEAT.down : HEAT.up
  return [0, 2, 4]
    .map((i) => {
      const part = Number.parseInt(full.slice(i, i + 2), 16)
      return Math.round(255 + (part - 255) * strength)
        .toString(16)
        .padStart(2, '0')
    })
    .join('')
    .toUpperCase()
}

/** Days since 1900, the way every spreadsheet counts them. */
export const serial = (at: number): number =>
  Number((at / DAY + 25_569).toFixed(6))

/** The figure a sheet keeps: a percent is a part of one there. */
export function stored(value: Cell, is: Is): Cell {
  if (typeof value !== 'number') return value
  if (!Number.isFinite(value)) return null
  if (is === 'percent' || is === 'share')
    return Number((value / 100).toFixed(8))
  return is === 'day' || is === 'time' ? serial(value) : value
}

const decimalsOf = (value: number): number => {
  const [digits, power = '0'] = String(value).split('e')
  const after = digits.includes('.')
    ? digits.length - digits.indexOf('.') - 1
    : 0
  return Math.max(0, after - Number(power))
}

const MOST_DECIMALS = 12

/**
 * How many decimals a column needs, so that its smallest figure still says
 * something. An average with fifteen of them is no better known for it.
 */
function decimalsFor(values: ReadonlyArray<Cell>, digits: number): number {
  return values.reduce<number>((most, value) => {
    if (typeof value !== 'number' || value === 0) return most
    const wanted = digits - 1 - Math.floor(Math.log10(Math.abs(value)))
    return Math.max(
      most,
      Math.min(decimalsOf(value), Math.max(0, wanted), MOST_DECIMALS),
    )
  }, 0)
}

/** How many decimals the figures of a column have, all of them the same. */
function decimalsAs(is: Is, values: ReadonlyArray<Cell>): number {
  switch (is) {
    case 'percent':
      // One, unless that leaves nothing of any of them.
      return values.length > 0 &&
        values.every(
          (value) => typeof value !== 'number' || Math.abs(value) < 1,
        )
        ? 2
        : 1
    case 'share':
      return Math.min(2, decimalsFor(values, 3))
    case 'price':
      return Math.max(2, decimalsFor(values, 5))
    default:
      return decimalsFor(values, 4)
  }
}

const withDecimals = (whole: string, decimals: number): string =>
  decimals === 0 ? whole : `${whole}.${'0'.repeat(decimals)}`

/** How a sheet or a chart is told to show a column. */
export function formatOf(is: Is, values: ReadonlyArray<Cell> = []): string {
  switch (is) {
    case 'text':
      return 'General'
    case 'day':
      return 'yyyy-mm-dd'
    case 'time':
      return 'yyyy-mm-dd hh:mm'
    case 'percent': {
      const shown = withDecimals('0', decimalsAs(is, values))
      return `+${shown}%;-${shown}%;${shown}%`
    }
    case 'share':
      return `${withDecimals('0', decimalsAs(is, values))}%`
    default:
      return withDecimals('#,##0', decimalsAs(is, values))
  }
}

/** The same on our own screen, the way this language writes figures. */
export function writtenAs(
  is: Is,
  values: ReadonlyArray<Cell>,
  language: string,
): (value: Cell) => string {
  if (is === 'text') return (value) => String(value ?? '')
  if (is === 'day' || is === 'time') {
    const days = new Intl.DateTimeFormat(language, {
      dateStyle: 'medium',
      ...(is === 'time' ? { timeStyle: 'short' } : {}),
    })
    return (value) => (typeof value === 'number' ? days.format(value) : '')
  }
  const decimals = decimalsAs(is, values)
  const figures = new Intl.NumberFormat(language, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    ...(is === 'percent' ? { signDisplay: 'exceptZero' } : {}),
  })
  const unit = is === 'percent' || is === 'share' ? '%' : ''
  return (value) =>
    typeof value === 'number' ? `${figures.format(value)}${unit}` : ''
}

export const valuesOf = (table: DataTable, column: number): Array<Cell> =>
  table.rows.map((row) => row[column] ?? null)

export const formatOfColumn = (table: DataTable, column: number): string =>
  formatOf(table.columns[column].is, valuesOf(table, column))
