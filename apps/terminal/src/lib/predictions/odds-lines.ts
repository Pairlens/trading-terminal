// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A month of odds for the leading answers of one question, on one scale.
 *
 * One scale is the point: the lines are read against each other, so the
 * distance between two of them has to be the distance between two answers. The
 * floor is zero for the same reason a bar's is. A question with a single line
 * has nothing to be compared with, and there the line fills its box instead,
 * down to a floor that keeps a quiet month from looking like a dramatic one.
 */

/** The narrowest range a lone line may fill, in probability. */
const MIN_RANGE = 0.06

/** Room for the stroke at the top and bottom, as a share of the box. */
const PAD = 0.04

export type OddsLine = {
  path: string
  /** Where it stands now, in the box. */
  y: number
}

/**
 * Paths in a `width` by `height` box, one per answer, null where a venue had
 * no history. Series are daily closes, oldest first, and they end together: an
 * answer listed ten days ago starts two thirds of the way in.
 *
 * `now` replaces the last close, so a line ends on the number its row shows.
 */
export function oddsLines(
  answers: ReadonlyArray<{
    closes: ReadonlyArray<number>
    now: number | null
  }>,
  days: number,
  width: number,
  height: number,
): Array<OddsLine | null> {
  const series = answers.map(({ closes, now }) => {
    const kept = closes.slice(-days)
    if (kept.length < 2) return null
    return now === null ? kept : [...kept.slice(0, -1), now]
  })
  const drawn = series.filter((values) => values !== null)
  if (drawn.length === 0) return series.map(() => null)

  let max = Math.max(...drawn.flat())
  let min = 0
  if (drawn.length === 1) {
    min = Math.min(...drawn[0])
    const missing = MIN_RANGE - (max - min)
    if (missing > 0) {
      min = Math.max(0, min - missing / 2)
      max = min + MIN_RANGE
    }
  }
  const range = max - min || 1

  const toY = (value: number) =>
    height * (1 - PAD - ((value - min) / range) * (1 - 2 * PAD))
  return series.map((values) => {
    if (!values) return null
    const start = days - values.length
    const path = values
      .map((value, index) => {
        const x = ((start + index) / (days - 1)) * width
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${toY(value).toFixed(1)}`
      })
      .join('')
    return { path, y: toY(values[values.length - 1]) }
  })
}

/**
 * Whether an answer's name fits inside its own bar.
 *
 * Estimated from the letter count rather than measured: it decides between two
 * good places for the same word, and measuring a hundred cards of text to do
 * that is a layout pass nobody would thank us for.
 */
export function nameFitsBar(name: string, barWidth: number): boolean {
  return barWidth >= name.length * 7.4 + 22
}

/** A probability with one decimal, and never a rounded-off certainty. */
export function formatProbability(price: number): string {
  const percent = price * 100
  if (percent === 0 || percent === 100) return `${percent}%`
  if (percent > 0 && percent < 0.1) return '<0.1%'
  if (percent > 99.9 && percent < 100) return '>99.9%'
  return `${percent.toFixed(1)}%`
}

/** A day's move in points: `+4.2`, `-8.0`. Null when the venue has none. */
export function formatPoints(change: number | undefined): string | null {
  if (change === undefined || !Number.isFinite(change)) return null
  const points = (Math.abs(change) * 100).toFixed(1)
  if (points === '0.0') return '0.0'
  return `${change > 0 ? '+' : '-'}${points}`
}
