// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a few years of days say, worked out for the drawings of a report.
 *
 * The writer asks for one of these by name and gives it a title. It never
 * sends a figure for any of them: how much a month made, how deep a fall was
 * and what came after a day are all counted here, from the closes of the
 * venue itself.
 */
import { followsAs, movedSince } from './group-facts'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'
import type { DraftOf } from './draft'
import type { Around } from './figures'
import type {
  AfterBlock,
  FallsBlock,
  MatrixBlock,
  MonthsBlock,
  ProfileBlock,
  SwingsBlock,
  VersusBlock,
} from './report'
import { toOldestFirst } from '@/lib/copilot/tool-deps'

const DAY = 86_400_000

/** Two decimals of a percent, which is what a report is kept with. */
const percent = (value: number) => Number(value.toFixed(2))

const closesOf = (candles: Array<CopilotCandle>) =>
  toOldestFirst(candles).filter(({ close }) => close > 0)

/** The place of the last bar that began by then. -1 when none did. */
function placeAt(bars: ReadonlyArray<CopilotCandle>, by: number): number {
  let place = bars.length - 1
  while (place >= 0 && bars[place].ts > by) place--
  return place
}

/** As many of them as a drawing has room for, the first and last among them. */
export function thinned<T>(
  items: ReadonlyArray<T>,
  most: number,
): ReadonlyArray<T> {
  if (items.length <= most) return items
  const step = (items.length - 1) / (most - 1)
  return Array.from({ length: most }, (_, i) => items[Math.round(i * step)])
}

// ── From the same day on ─────────────────────────────────────────────

const HALF_YEAR = 182 * DAY
const MOST_LINES = 5
const LINE_POINTS = 90

/** The ones that were named, or the first few when nobody named any. */
function chosen(
  around: ReadonlyArray<Around>,
  symbols: ReadonlyArray<string>,
  most: number,
): Array<Around> {
  const wanted = symbols.map((symbol) => symbol.trim().toUpperCase())
  const own = around.filter(({ side }) => side === 'own')
  const others = around.filter(({ side }) => side !== 'own')
  const named = wanted.flatMap(
    (symbol) => others.find((one) => one.symbol.toUpperCase() === symbol) ?? [],
  )
  return [...new Set([...own, ...(named.length > 0 ? named : others)])].slice(
    0,
    most,
  )
}

export function versusBlock(
  { title, since, symbols, notes }: DraftOf<'versus'>,
  around: ReadonlyArray<Around>,
  now: number,
): VersusBlock | null {
  const lines = chosen(around, symbols, MOST_LINES)
    .map(({ instrument, symbol, candles, side }) => ({
      name: instrument.name,
      symbol,
      own: side === 'own' || undefined,
      bars: closesOf(candles),
    }))
    .filter(({ bars }) => bars.length > 1)
  if (lines.length < 2) return null
  const asked = Math.min(since ?? now - HALF_YEAR, now - 7 * DAY)
  // One that is younger than that day has no line from it. When only one is
  // old enough, they all start with the youngest.
  const old = lines.filter(({ bars }) => bars[0].ts <= asked + 4 * DAY)
  const kept = old.length > 1 ? old : lines
  const start = Math.max(asked, ...kept.map(({ bars }) => bars[0].ts))
  const rows = kept.flatMap(({ bars, ...who }) => {
    const first = Math.max(0, placeAt(bars, start + DAY - 1))
    const from = bars[first]
    const points = bars
      .slice(first)
      .map(({ ts, close }): [number, number] => [
        ts,
        percent((close / from.close - 1) * 100),
      ])
    return points.length > 1
      ? [{ ...who, points: [...thinned(points, LINE_POINTS)] }]
      : []
  })
  return rows.length < 2
    ? null
    : { kind: 'versus', title, since: start, rows, notes }
}

// ── Month by month ───────────────────────────────────────────────────

const LEAST_MONTHS = 6

export function monthsBlock(
  { title }: Pick<DraftOf<'months'>, 'title'>,
  days: Array<CopilotCandle>,
): MonthsBlock | null {
  const bars = closesOf(days)
  const first = bars.at(0)
  if (!first) return null
  /** The last close of each month, and of the one before all of them. */
  const ends = new Map<number, number>()
  const monthOf = (at: number) => {
    const date = new Date(at)
    return date.getUTCFullYear() * 12 + date.getUTCMonth()
  }
  for (const { ts, close } of bars) ends.set(monthOf(ts), close)
  const begins = monthOf(first.ts)
  // A month that was joined halfway says nothing about that month.
  const whole = new Date(first.ts).getUTCDate() <= 4
  const moved = [...ends].flatMap(([month, close]) => {
    const before =
      month === begins ? (whole ? first.close : null) : ends.get(month - 1)
    return before ? [[month, percent((close / before - 1) * 100)] as const] : []
  })
  if (moved.length < LEAST_MONTHS) return null
  const byMonth = new Map(moved)
  const last = monthOf(bars.at(-1)!.ts)
  const years: MonthsBlock['years'] = []
  for (
    let year = Math.floor(begins / 12);
    year <= Math.floor(last / 12);
    year++
  ) {
    const months = Array.from(
      { length: 12 },
      (_, month) => byMonth.get(year * 12 + month) ?? null,
    )
    if (months.every((month) => month === null)) continue
    // Only the years after the first have a close to start from.
    const from = ends.get(year * 12 - 1) ?? first.close
    const to = ends.get(Math.min(last, year * 12 + 11)) ?? from
    years.push({
      year,
      months,
      all: percent((to / from - 1) * 100),
      part:
        months.includes(null) || year === Math.floor(last / 12) || undefined,
    })
  }
  return { kind: 'months', title, years }
}

// ── Under the last high ──────────────────────────────────────────────

const FALLS = 5
/** Less than this is a day, not a fall. */
const SHALLOW = -3
const UNDER_POINTS = 150

export function fallsOf(days: Array<CopilotCandle>): FallsBlock['falls'] {
  const falls: FallsBlock['falls'] = []
  let top: CopilotCandle | null = null
  let low: CopilotCandle | null = null
  const done = (back: number | null) => {
    if (top && low)
      falls.push({
        from: top.ts,
        low: low.ts,
        percent: percent((low.close / top.close - 1) * 100),
        back,
      })
    low = null
  }
  for (const bar of closesOf(days)) {
    if (!top || bar.close >= top.close) {
      done(bar.ts)
      top = bar
    } else if (!low || bar.close < low.close) low = bar
  }
  done(null)
  return falls
    .filter((fall) => fall.percent <= SHALLOW)
    .sort((a, b) => a.percent - b.percent)
    .slice(0, FALLS)
}

export function fallsBlock(
  { title }: Pick<DraftOf<'falls'>, 'title'>,
  days: Array<CopilotCandle>,
): FallsBlock | null {
  const falls = fallsOf(days)
  if (falls.length === 0) return null
  let top = 0
  const under = closesOf(days).map(({ ts, close }): [number, number] => {
    top = Math.max(top, close)
    return [ts, percent((close / top - 1) * 100)]
  })
  // The deepest day of each stretch stays, or thinning would fill the holes.
  const size = Math.ceil(under.length / UNDER_POINTS)
  const kept: FallsBlock['under'] = []
  for (let i = 0; i < under.length; i += size)
    kept.push(under.slice(i, i + size).reduce((a, b) => (b[1] < a[1] ? b : a)))
  const last = under.at(-1)!
  if (kept.at(-1)![0] !== last[0]) kept.push(last)
  return { kind: 'falls', title, under: kept, falls }
}

// ── Together or not ──────────────────────────────────────────────────

const MOST_ROWS = 8
/** What `against` compares: two months of days that both have. */
const COMPARED = 60

export function matrixBlock(
  { title, symbols }: DraftOf<'matrix'>,
  around: ReadonlyArray<Around>,
): MatrixBlock | null {
  const all = chosen(around, symbols, MOST_ROWS)
  const read = all.map((a, i) =>
    all.map((b, j) => {
      const follows = i === j ? 1 : followsAs(a.candles, b.candles)
      return follows === null ? null : percent(follows)
    }),
  )
  // One that can be compared with none of the others is a row of holes.
  const kept = all.flatMap((_, i) =>
    read[i].some((value, j) => i !== j && value !== null) ? [i] : [],
  )
  if (kept.length < 3) return null
  return {
    kind: 'matrix',
    title,
    rows: kept.map((i) => ({
      name: all[i].instrument.name,
      symbol: all[i].symbol,
    })),
    values: kept.map((i) => kept.map((j) => read[i][j])),
    days: COMPARED,
  }
}

// ── What came after ──────────────────────────────────────────────────

/** Bars before the day, to see what it came out of. */
const LEAD = 5

export function afterBlock(
  { title, days: asked }: DraftOf<'after'>,
  days: Array<CopilotCandle>,
): AfterBlock | null {
  const bars = closesOf(days)
  // What trades on Saturdays has weeks of seven bars, and a stock has five.
  const daily = bars.some(({ ts }) => new Date(ts).getUTCDay() === 6)
  const steps: AfterBlock['steps'] = [
    { bars: 2, is: 'days' },
    { bars: daily ? 7 : 5, is: 'week' },
    { bars: daily ? 30 : 21, is: 'month' },
  ]
  const most = steps[2].bars
  const rows = asked.flatMap(({ day, text }) => {
    const before = placeAt(bars, day - DAY + 1)
    if (before < LEAD || before >= bars.length - 1) return []
    const from = bars[before].close
    return [
      {
        at: day,
        text,
        path: bars
          .slice(before - LEAD, before + most + 1)
          .map(({ close }) => percent((close / from - 1) * 100)),
      },
    ]
  })
  return rows.length < 2
    ? null
    : {
        kind: 'after',
        title,
        rows: rows.sort((a, b) => b.at - a.at),
        start: LEAD,
        steps,
      }
}

// ── How far in a day ─────────────────────────────────────────────────

const YEAR_OF_DAYS = 365
const LEAST_DAYS = 60
/** Bars on each side of zero, at most. What is further out is in the last. */
const SIDE = 10

export function swingsBlock(
  { title }: Pick<DraftOf<'swings'>, 'title'>,
  days: Array<CopilotCandle>,
): SwingsBlock | null {
  const bars = closesOf(days).slice(-YEAR_OF_DAYS - 1)
  const moves = bars
    .slice(1)
    .map(({ close }, i) => (close / bars[i].close - 1) * 100)
  if (moves.length < LEAST_DAYS) return null
  const sorted = [...moves].sort((a, b) => a - b)
  const at = (share: number) => sorted[Math.round(share * (sorted.length - 1))]
  const reach = Math.max(-at(0.01), at(0.99))
  // Nothing moved: a coin that is worth a dollar every day.
  if (!(reach > 0.02)) return null
  const width =
    [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].find(
      (step) => reach / step <= SIDE,
    ) ?? 20
  const side = Math.min(SIDE, Math.ceil(reach / width))
  const counted = Array.from({ length: side * 2 }, (_, i) => ({
    from: percent((i - side) * width),
    days: 0,
  }))
  for (const move of moves) {
    const i = Math.floor(move / width) + side
    counted[Math.max(0, Math.min(counted.length - 1, i))].days++
  }
  return {
    kind: 'swings',
    title,
    width,
    bars: counted,
    days: moves.length,
    usual: [percent(at(0.05)), percent(at(0.95))],
    last: percent(moves.at(-1)!),
  }
}

// ── At which prices ──────────────────────────────────────────────────

const SHELVES = 24
const MOST_OF_IT = 0.7

export function profileBlock(
  { title }: Pick<DraftOf<'profile'>, 'title'>,
  days: Array<CopilotCandle>,
): ProfileBlock | null {
  const bars = closesOf(days).slice(-YEAR_OF_DAYS)
  if (bars.length < LEAST_DAYS) return null
  const lowest = Math.min(...bars.map(({ low }) => low))
  const highest = Math.max(...bars.map(({ high }) => high))
  const tall = (highest - lowest) / SHELVES
  if (!(tall > 0) || !(lowest > 0)) return null
  const held = new Array<number>(SHELVES).fill(0)
  const shelf = (price: number) =>
    Math.max(0, Math.min(SHELVES - 1, Math.floor((price - lowest) / tall)))
  for (const { low, high, volume } of bars) {
    // Nobody wrote down at which price of the day, so all of them alike.
    const [from, to] = [shelf(low), shelf(high)]
    for (let i = from; i <= to; i++) held[i] += volume / (to - from + 1)
  }
  const all = held.reduce((sum, value) => sum + value, 0)
  if (!(all > 0)) return null
  // From the busiest one outwards, always towards the busier side.
  let low = held.indexOf(Math.max(...held))
  let high = low
  let inside = held[low]
  while (inside < all * MOST_OF_IT) {
    const under = held[low - 1] ?? -1
    const over = held[high + 1] ?? -1
    if (over >= under) inside += held[++high]
    else inside += held[--low]
  }
  const edge = (i: number) => Number((lowest + i * tall).toPrecision(6))
  return {
    kind: 'profile',
    title,
    closes: [
      ...thinned(
        bars.map(({ ts, close }): [number, number] => [ts, close]),
        180,
      ),
    ],
    shelves: held.map((value, i) => ({
      low: edge(i),
      high: edge(i + 1),
      share: Number((value / all).toFixed(4)),
    })),
    most: [edge(low), edge(high + 1)],
  }
}

// ── For the one who writes ───────────────────────────────────────────

const day = (at: number) => new Date(at).toISOString().slice(0, 10)

/** The same falls and months in figures, so the words fit the drawing. */
export function yearsFacts(days: Array<CopilotCandle>) {
  const bars = closesOf(days)
  if (bars.length < 200) return null
  const months = monthsBlock({ title: '' }, days)
  return {
    from: day(bars[0].ts),
    highestClose: bars.reduce((a, b) => (b.close > a.close ? b : a)).close,
    deepestFalls: fallsOf(days).map((fall) => ({
      from: day(fall.from),
      lowest: day(fall.low),
      percent: fall.percent,
      asHighAgain: fall.back === null ? 'not yet' : day(fall.back),
    })),
    percentByYear: months?.years.map(({ year, all }) => `${year}: ${all}`),
  }
}

/** The last 30 days of whatever trades here, for the tiles of a whole. */
export function monthOf(
  around: ReadonlyArray<Around>,
  symbol: string,
  now: number,
): number | undefined {
  const known = around.find(
    (one) => one.symbol.toUpperCase() === symbol.trim().toUpperCase(),
  )
  const moved = known && movedSince(known.candles, now - 30 * DAY)
  return typeof moved === 'number' ? percent(moved) : undefined
}
