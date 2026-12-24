/**
 * Turns the two series (mentions, index) into the rows, totals and chart
 * points the pane draws. Pure functions, no network.
 */
import type { Series } from './assetfeed'

export type Row = {
  /** A UTC day, `YYYY-MM-DD`. */
  date: string
  mentions: number | null
  /** `null` when the day has no index: too few posts. A gap, never a zero. */
  index: number | null
}

export type Summary = {
  /** Sum of the daily counts that exist. */
  total: number
  /** Days that have a mentions value. */
  countedDays: number
  /** The newest day that has a mentions value. */
  latestCountedDate: string | null
  /** The newest day that has an index. */
  latestIndex: { date: string; value: number } | null
  averageIndex: number | null
  /** Days in the range with no index. */
  daysWithoutIndex: number
}

/** One row per day found in either series, oldest first. */
export function mergeRows(
  mentions: Series | null,
  index: Series | null,
): Array<Row> {
  const byDate = new Map<string, Row>()
  const row = (date: string): Row => {
    let r = byDate.get(date)
    if (!r) {
      r = { date, mentions: null, index: null }
      byDate.set(date, r)
    }
    return r
  }
  for (const p of mentions?.points ?? []) row(p.date).mentions = p.value
  for (const p of index?.points ?? []) row(p.date).index = p.value
  return [...byDate.values()].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  )
}

/** The rows of the last `days` calendar days, counted back from the newest row. */
export function lastDays(rows: ReadonlyArray<Row>, days: number): Array<Row> {
  const newest = rows[rows.length - 1]
  if (!newest) return []
  const from = new Date(Date.parse(newest.date) - (days - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10)
  return rows.filter((r) => r.date >= from)
}

export function summarize(rows: ReadonlyArray<Row>): Summary {
  let total = 0
  let countedDays = 0
  let latestCountedDate: string | null = null
  let indexSum = 0
  let indexDays = 0
  let latestIndex: Summary['latestIndex'] = null
  for (const r of rows) {
    if (r.mentions !== null) {
      total += r.mentions
      countedDays += 1
      latestCountedDate = r.date
    }
    if (r.index !== null) {
      indexSum += r.index
      indexDays += 1
      latestIndex = { date: r.date, value: r.index }
    }
  }
  return {
    total,
    countedDays,
    latestCountedDate,
    latestIndex,
    averageIndex: indexDays > 0 ? indexSum / indexDays : null,
    daysWithoutIndex: rows.length - indexDays,
  }
}

export type ChartPoint = { t: string; v: number | null }

/** Chart points for one column. A missing value stays `null`: a gap. */
export function chartPoints(
  rows: ReadonlyArray<Row>,
  column: 'mentions' | 'index',
): Array<ChartPoint> {
  return rows.map((r) => ({ t: r.date, v: r[column] }))
}
