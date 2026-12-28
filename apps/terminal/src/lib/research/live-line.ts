// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A chart the terminal has just read, small enough to be drawn while the
 * report is on its way: its closes, how far it came, and what stands out in it.
 */
import { deepestFall, movedSince } from './group-facts'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'
import { toOldestFirst } from '@/lib/copilot/tool-deps'

/** Bars that were read, and whose they are. */
export type SeenBars = {
  name: string
  /** It is what the report is about. */
  own?: boolean
  candles: ReadonlyArray<Pick<CopilotCandle, 'ts' | 'close'>>
}

/** What stands out in a line: one place, or the way between two. */
export type LineMark =
  | { kind: 'high' | 'low'; at: number; close: number }
  | { kind: 'month' | 'fall'; from: number; to: number; percent: number }

export type LiveLine = {
  name: string
  own: boolean
  points: Array<[at: number, close: number]>
  /** In percent, over 30 days. Null when it does not go back that far. */
  month: number | null
  /** Only for the one that is drawn large. */
  marks: Array<LineMark>
}

const DAY = 86_400_000
/** More than this nobody can tell apart at the size they are drawn. */
const POINTS = { own: 180, other: 44 }
/** A move of less is not worth pointing at. */
const WORTH_A_MARK = 3

/** The closes at even steps, with the first, the last and the turns kept. */
function thinned(
  points: LiveLine['points'],
  most: number,
  keep: ReadonlySet<number>,
): LiveLine['points'] {
  if (points.length <= most) return points
  const step = (points.length - 1) / (most - 1)
  const kept = new Set(
    Array.from({ length: most }, (_, i) => Math.round(i * step)),
  )
  return points.filter(([at], i) => kept.has(i) || keep.has(at))
}

export function lineOf({ name, own = false, candles }: SeenBars): LiveLine {
  const bars = toOldestFirst([...candles] as Array<CopilotCandle>).filter(
    ({ close }) => close > 0,
  )
  const last = bars.at(-1)
  const month = last ? movedSince(bars, last.ts - 30 * DAY) : null
  const marks: Array<LineMark> = []
  if (own && last && bars.length > 20) {
    const high = bars.reduce((a, b) => (b.close > a.close ? b : a))
    const low = bars.reduce((a, b) => (b.close < a.close ? b : a))
    marks.push({ kind: 'high', at: high.ts, close: high.close })
    const fall = deepestFall(bars)
    if (fall && fall.fell < -WORTH_A_MARK)
      marks.push({
        kind: 'fall',
        from: fall.from.at,
        to: fall.to.at,
        percent: fall.fell,
      })
    marks.push({ kind: 'low', at: low.ts, close: low.close })
    if (month !== null && Math.abs(month) > WORTH_A_MARK)
      marks.push({
        kind: 'month',
        from: last.ts - 30 * DAY,
        to: last.ts,
        percent: month,
      })
  }
  const turns = new Set(
    marks.flatMap((mark) => ('at' in mark ? [mark.at] : [mark.from, mark.to])),
  )
  return {
    name,
    own,
    points: thinned(
      bars.map(({ ts, close }) => [ts, close]),
      own ? POINTS.own : POINTS.other,
      turns,
    ),
    month,
    marks,
  }
}
