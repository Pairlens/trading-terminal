// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Figures out of a page, put in the order a drawing needs.
 *
 * The writer copies them and the terminal does the sums: what is left at the
 * end of a bridge, how large a share is, which dot is the one the report is
 * about. A model that adds up is a model that gets it wrong now and then.
 */
import { monthOf } from './price-figures'
import { baseOf } from './subject'
import type { ResearchAsk } from './ask'
import type { DraftOf } from './draft'
import type { Around } from './figures'
import type {
  BridgeBlock,
  Cited,
  DotsBlock,
  RangesBlock,
  SeriesBlock,
  TilesBlock,
} from './report'

/** What the writer sent, once somebody looked up who says so. */
type Page<TKind extends 'series' | 'bridge' | 'dots' | 'ranges' | 'tiles'> =
  Omit<DraftOf<TKind>, 'sources'>

export function seriesBlock(
  { series, labels, expected, as, title, unit }: Page<'series'>,
  cited: Array<Cited>,
): SeriesBlock | null {
  const rows = series
    .map(({ name, values }) => ({
      name,
      values: labels.map((_, i) => values[i] ?? null),
    }))
    // One figure is a fact, not a line.
    .filter(({ values }) => values.filter((value) => value !== null).length > 1)
  if (rows.length === 0) return null
  // Parts under zero can not lie on top of each other.
  const stacks =
    as === 'stack' &&
    rows.length > 1 &&
    rows.every(({ values }) => values.every((value) => (value ?? 0) >= 0))
  return {
    kind: 'series',
    as: stacks ? 'stack' : 'lines',
    title,
    unit,
    labels,
    expected: Math.min(expected, labels.length - 1),
    rows,
    cited,
  }
}

/** Off by less than this share is rounding. */
const ROUNDING = 0.01

export function bridgeBlock(
  { title, unit, start, steps, end }: Page<'bridge'>,
  cited: Array<Cited>,
): BridgeBlock {
  const sum = steps.reduce((total, { value }) => total + value, start.value)
  const exact = (value: number) => Number(value.toPrecision(6))
  const said = end.value
  const left = said === undefined ? 0 : exact(said - sum)
  const missing = Math.abs(left) > Math.abs(start.value) * ROUNDING
  return {
    kind: 'bridge',
    title,
    unit,
    start,
    steps: missing ? [...steps, { label: '', value: left, rest: true }] : steps,
    end: { label: end.label, value: said ?? exact(sum) },
    cited,
  }
}

/** Whether it is the one the report is about. */
function isSubject(
  { about }: ResearchAsk,
  { name, symbol }: { name: string; symbol?: string },
): boolean {
  if (about.kind !== 'one') return false
  const base = baseOf(about.ref).toUpperCase()
  return (
    symbol?.trim().toUpperCase() === base ||
    name.trim().toUpperCase() === base ||
    name.trim().toLowerCase() === about.name.trim().toLowerCase()
  )
}

export function dotsBlock(
  { title, across, up, points }: Page<'dots'>,
  cited: Array<Cited>,
  ask: ResearchAsk,
): DotsBlock {
  return {
    kind: 'dots',
    title,
    across,
    up,
    points: points.map((point) => ({
      ...point,
      symbol: point.symbol || undefined,
      own: isSubject(ask, point) || undefined,
    })),
    cited,
  }
}

export function rangesBlock(
  { title, rows }: Page<'ranges'>,
  cited: Array<Cited>,
): RangesBlock | null {
  const kept = rows
    // Some send them the other way round. Two that are the same are no range.
    .map((row) => ({
      ...row,
      low: Math.min(row.low, row.high),
      high: Math.max(row.low, row.high),
    }))
    .filter(({ low, high }) => high > low)
    .map((row) =>
      row.middle !== undefined &&
      (row.middle < row.low || row.middle > row.high)
        ? { ...row, middle: undefined }
        : row,
    )
  return kept.length > 0 ? { kind: 'ranges', title, rows: kept, cited } : null
}

export function tilesBlock(
  { title, unit, parts }: Page<'tiles'>,
  cited: Array<Cited>,
  around: ReadonlyArray<Around>,
  now: number,
): TilesBlock {
  return {
    kind: 'tiles',
    title,
    unit,
    parts: [...parts]
      .sort((a, b) => b.value - a.value)
      .map(({ name, symbol, value }) => ({
        name,
        symbol: symbol || undefined,
        value,
        percent: symbol ? monthOf(around, symbol, now) : undefined,
      })),
    cited,
  }
}
