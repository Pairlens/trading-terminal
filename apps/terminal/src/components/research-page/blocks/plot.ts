// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The arithmetic of the drawings in a report: scales, ticks, and room for words. */

export type Point = { x: number; y: number }

/** Round figures between two values, about as many as asked for. */
export function ticksBetween(
  low: number,
  high: number,
  count: number,
): Array<number> {
  const span = high - low
  if (!(span > 0) || count < 1) return []
  const rough = span / count
  const power = 10 ** Math.floor(Math.log10(rough))
  const step =
    [1, 2, 2.5, 5, 10].map((by) => by * power).find((by) => by >= rough) ??
    10 * power
  const ticks: Array<number> = []
  for (let n = Math.ceil(low / step); n * step <= high; n++)
    ticks.push(Number((n * step).toPrecision(12)))
  return ticks
}

/** The powers of ten between two values, for figures that differ that much. */
export function decadesBetween(low: number, high: number): Array<number> {
  const decades: Array<number> = []
  for (
    let power = Math.ceil(Math.log10(low) - 1e-9);
    power <= Math.log10(high) + 1e-9;
    power++
  )
    decades.push(Number((10 ** power).toPrecision(12)))
  return decades
}

/** Where a month or a year begins, as many as there is room for. */
export function daysBetween(
  from: number,
  to: number,
  count: number,
  language: string,
): Array<{ at: number; label: string }> {
  const start = new Date(from)
  const months =
    (new Date(to).getFullYear() - start.getFullYear()) * 12 +
    new Date(to).getMonth() -
    start.getMonth()
  const every =
    [1, 2, 3, 6, 12, 24, 60].find((step) => months / step <= count) ?? 120
  const ticks: Array<{ at: number; label: string }> = []
  const first = every >= 12 ? 12 - start.getMonth() : 1
  const format = new Intl.DateTimeFormat(
    language,
    every >= 12 ? { year: 'numeric' } : { month: 'short' },
  )
  for (let month = first; month <= months; month += every) {
    const at = new Date(
      start.getFullYear(),
      start.getMonth() + month,
      1,
    ).getTime()
    ticks.push({ at, label: format.format(at) })
  }
  return ticks
}

/**
 * Tags on one edge, moved apart until none covers another. The order stays,
 * and the group moves as little as it can.
 */
export function spread(
  wanted: ReadonlyArray<number>,
  gap: number,
  low: number,
  high: number,
): Array<number> {
  const order = wanted.map((at, i) => ({ at, i })).sort((a, b) => a.at - b.at)
  const placed = new Array<number>(wanted.length)
  let floor = low
  for (const { at, i } of order) {
    placed[i] = Math.max(at, floor)
    floor = placed[i] + gap
  }
  let ceiling = high
  for (const { i } of order.reverse()) {
    placed[i] = Math.min(placed[i], ceiling)
    ceiling = placed[i] - gap
  }
  return placed
}

export type Placed = {
  left: number
  top: number
  align: 'left' | 'right'
}

const HEIGHT = 36
const AWAY = 9

/**
 * Where the words next to a point go: the corner around it that covers the
 * least of the line and none of the words that are already there. Null when
 * every corner is taken, because half a sentence is worse than none.
 */
export function placeNotes(
  points: ReadonlyArray<Point & { width: number }>,
  line: ReadonlyArray<Point>,
  room: { width: number; height: number },
): Array<Placed | null> {
  const taken: Array<{ left: number; top: number; width: number }> = []
  const overlaps = (
    a: { left: number; top: number; width: number },
    b: { left: number; top: number; width: number },
  ) =>
    a.left < b.left + b.width + 8 &&
    b.left < a.left + a.width + 8 &&
    a.top < b.top + HEIGHT + 3 &&
    b.top < a.top + HEIGHT + 3

  return points.map(({ x, y, width }) => {
    const corners = (['right', 'left'] as const).flatMap((side) =>
      [y - HEIGHT - 4, y - HEIGHT / 2, y + 7].map((top, i) => ({
        side,
        // Level with the point is right on a line that goes on from it.
        cost: i === 1 ? 2 : 0,
        width,
        top,
        left: side === 'right' ? x + AWAY : x - AWAY - width,
      })),
    )
    let best: (typeof corners)[number] | null = null
    let least = Infinity
    for (const corner of corners) {
      if (
        corner.left < 0 ||
        corner.left + width > room.width ||
        corner.top < 0 ||
        corner.top + HEIGHT > room.height ||
        taken.some((other) => overlaps(corner, other))
      )
        continue
      const covered = line.filter(
        (point) =>
          point.x > corner.left - 3 &&
          point.x < corner.left + width + 3 &&
          point.y > corner.top - 3 &&
          point.y < corner.top + HEIGHT + 3,
      ).length
      const cost = covered + corner.cost
      if (cost < least) {
        least = cost
        best = corner
      }
    }
    if (!best) return null
    taken.push(best)
    return best.side === 'right'
      ? { left: best.left, top: best.top, align: 'left' }
      : // From its right edge, so that short words still touch the point.
        { left: best.left + width, top: best.top, align: 'right' }
  })
}

/** About how wide words are, before they are drawn. */
export const wordsWidth = (words: string, most = 190, letter = 7.9): number =>
  Math.min(most, Math.ceil(words.length * letter) + 4)

export const pathOf = (points: ReadonlyArray<Point>): string =>
  points
    .map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join('')

/** `40K`, `8.1M`, `130.5`: a figure that is read, not added up. */
export const shortNumber = (value: number, language: string): string => {
  const long = Math.abs(value) >= 10_000
  return new Intl.NumberFormat(language, {
    notation: long ? 'compact' : 'standard',
    // What a page says with four figures is not rounded to three.
    maximumSignificantDigits: long ? 3 : 4,
  }).format(value)
}

export type Tile = { left: number; top: number; width: number; height: number }

/**
 * A room cut into tiles as large as their share, each as near to a square as
 * it gets: wide ones and thin ones can not be compared. The largest comes first.
 */
export function tilesIn(
  values: ReadonlyArray<number>,
  width: number,
  height: number,
): Array<Tile> {
  const all = values.reduce((sum, value) => sum + value, 0)
  if (!(all > 0) || !(width > 0) || !(height > 0)) return []
  const areas = values.map((value) => (value / all) * width * height)
  const tiles: Array<Tile> = []
  let room: Tile = { left: 0, top: 0, width, height }
  /** The longest side of the worst tile, against its other side. */
  const worst = (row: ReadonlyArray<number>, side: number) => {
    const thick = row.reduce((sum, area) => sum + area, 0) / side
    return Math.max(
      ...row.map((area) => Math.max(area / thick ** 2, thick ** 2 / area)),
    )
  }
  for (let from = 0; from < areas.length;) {
    const side = Math.min(room.width, room.height)
    let to = from + 1
    while (
      to < areas.length &&
      worst(areas.slice(from, to + 1), side) <=
        worst(areas.slice(from, to), side)
    )
      to++
    const row = areas.slice(from, to)
    const thick = row.reduce((sum, area) => sum + area, 0) / side
    const upright = room.width >= room.height
    let along = 0
    for (const area of row) {
      const long = area / thick
      tiles.push(
        upright
          ? {
              left: room.left,
              top: room.top + along,
              width: thick,
              height: long,
            }
          : {
              left: room.left + along,
              top: room.top,
              width: long,
              height: thick,
            },
      )
      along += long
    }
    room = upright
      ? { ...room, left: room.left + thick, width: room.width - thick }
      : { ...room, top: room.top + thick, height: room.height - thick }
    from = to
  }
  return tiles
}

/** The colours of several things in one drawing, in the order they came. */
export const SERIES = [1, 2, 3, 4, 5].map((n) => `var(--rs-${n})`)

/** `60 days`, the way the reader says it. */
export const inDays = (
  count: number,
  language: string,
  signDisplay: 'auto' | 'exceptZero' = 'auto',
): string =>
  new Intl.NumberFormat(language, {
    style: 'unit',
    unit: 'day',
    unitDisplay: 'long',
    signDisplay,
  }).format(count)
