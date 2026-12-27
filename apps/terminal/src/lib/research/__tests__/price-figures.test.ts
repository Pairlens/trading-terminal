// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a few years of days say, counted by hand and by the terminal. */
import { describe, expect, test } from 'bun:test'

import {
  afterBlock,
  fallsBlock,
  fallsOf,
  matrixBlock,
  monthsBlock,
  profileBlock,
  swingsBlock,
  thinned,
  versusBlock,
  yearsFacts,
} from '../price-figures'
import { DAY, TODAY, coin, daily, wave } from './fixtures'
import type { Around } from '../figures'

const flat = (length: number, close = 100) =>
  Array.from({ length }, () => close)

const one = (
  symbol: string,
  closes: ReadonlyArray<number>,
  over: Partial<Around> = {},
): Around => ({
  instrument: coin(symbol),
  symbol,
  candles: daily(closes),
  ...over,
})

describe('as many as there is room for', () => {
  test('the first and the last stay', () => {
    const items = Array.from({ length: 500 }, (_, i) => i)
    const kept = thinned(items, 90)
    expect(kept).toHaveLength(90)
    expect([kept[0], kept.at(-1)]).toEqual([0, 499])
    expect(new Set(kept).size).toBe(90)
    expect(thinned([1, 2, 3], 90)).toEqual([1, 2, 3])
  })
})

describe('from the same day on', () => {
  const draft = {
    kind: 'versus' as const,
    title: 'Side by side',
    symbols: [],
    notes: [],
  }
  const since = TODAY - 10 * DAY

  test('each starts at zero on that day, its own one first', () => {
    const block = versusBlock(
      { ...draft, since },
      [
        one('ETH', [...flat(20, 50), 60, ...flat(9, 75)]),
        one('SOL', [...flat(20), 90, ...flat(9, 80)], { side: 'own' }),
      ],
      TODAY,
    )!
    expect(block.since).toBe(since)
    expect(block.rows.map(({ symbol, own }) => [symbol, own])).toEqual([
      ['SOL', true],
      ['ETH', undefined],
    ])
    expect(block.rows.map(({ points }) => points[0])).toEqual([
      [since, 0],
      [since, 0],
    ])
    expect(block.rows.map(({ points }) => points.at(-1)![1])).toEqual([-20, 50])
  })

  test('only the ones that were named, when somebody named them', () => {
    const all = [
      one('SOL', flat(30), { side: 'own' }),
      one('ETH', flat(30)),
      one('XRP', flat(30)),
    ]
    const names = (symbols: Array<string>) =>
      versusBlock({ ...draft, symbols }, all, TODAY)?.rows.map(
        ({ symbol }) => symbol,
      )
    expect(names([' xrp '])).toEqual(['SOL', 'XRP'])
    expect(names([])).toEqual(['SOL', 'ETH', 'XRP'])
  })

  test('one that is too young stays out, unless that leaves one alone', () => {
    const young = one('NEW', flat(5))
    const old = one('ETH', flat(60))
    const own = one('SOL', flat(60), { side: 'own' })
    const asked = { ...draft, since: TODAY - 40 * DAY }
    expect(
      versusBlock(asked, [own, old, young], TODAY)?.rows.map((r) => r.symbol),
    ).toEqual(['SOL', 'ETH'])
    expect(versusBlock(asked, [own, young], TODAY)).toMatchObject({
      since: TODAY - 4 * DAY,
      rows: [{ symbol: 'SOL' }, { symbol: 'NEW' }],
    })
  })

  test('a day in the future is a week ago, and one line is none', () => {
    const own = one('SOL', flat(60), { side: 'own' })
    expect(
      versusBlock(
        { ...draft, since: TODAY + 9 * DAY },
        [own, one('ETH', flat(60))],
        TODAY,
      )?.since,
    ).toBe(TODAY - 7 * DAY)
    expect(versusBlock(draft, [own], TODAY)).toBeNull()
  })
})

describe('month by month', () => {
  // From 1 January 2026 on, one percent of the first price up each month.
  const start = Date.UTC(2026, 0, 1)
  const last = Date.UTC(2026, 7, 10)
  const days = Math.round((last - start) / DAY) + 1
  const closes = Array.from({ length: days }, (_, i) => {
    const month = new Date(start + i * DAY).getUTCMonth()
    return 100 * 1.1 ** month
  })

  test('a month goes from the last close of the one before it', () => {
    const block = monthsBlock(
      { title: 'x' },
      daily(closes, () => 1, last),
    )!
    expect(block.years).toHaveLength(1)
    const [{ year, months, all, part }] = block.years
    expect(year).toBe(2026)
    expect(months.slice(0, 8)).toEqual([0, 10, 10, 10, 10, 10, 10, 10])
    expect(months.slice(8)).toEqual([null, null, null, null])
    expect(all).toBeCloseTo((1.1 ** 7 - 1) * 100, 1)
    expect(part).toBe(true)
  })

  test('a month it was only there for the end of is left out', () => {
    const block = monthsBlock(
      { title: 'x' },
      daily(closes.slice(20), () => 1, last),
    )!
    expect(block.years[0].months.slice(0, 3)).toEqual([null, 10, 10])
  })

  test('a year counts from the last close of the year before', () => {
    const long = daily([...flat(500), ...flat(100, 150)])
    const { years } = monthsBlock({ title: 'x' }, long)!
    const [before, now] = years.slice(-2)
    expect([before.year, now.year]).toEqual([2025, 2026])
    expect(now.all).toBe(50)
    expect(before.all).toBe(0)
  })

  test('a few months are not a calendar', () => {
    expect(monthsBlock({ title: 'x' }, daily(flat(100)))).toBeNull()
    expect(monthsBlock({ title: 'x' }, [])).toBeNull()
  })
})

describe('under the last high', () => {
  const closes = [100, 80, 60, 90, 100, 110, 99, 111, 109, 112, 56, 70]

  test('the deepest first, with the day it stood as high again', () => {
    const falls = fallsOf(daily(closes))
    expect(falls.map(({ percent }) => percent)).toEqual([-50, -40, -10])
    const at = (index: number) => TODAY - (closes.length - 1 - index) * DAY
    expect(falls[0]).toMatchObject({ from: at(9), low: at(10), back: null })
    expect(falls[1]).toMatchObject({ from: at(0), low: at(2), back: at(4) })
  })

  test('thinning keeps the bottom of every hole', () => {
    const long = Array.from({ length: 1_500 }, (_, i) =>
      i === 777 ? 40 : 100 + i / 100,
    )
    const { under } = fallsBlock({ title: 'x' }, daily(long))!
    expect(under.length).toBeLessThan(160)
    expect(Math.min(...under.map(([, percent]) => percent))).toBeLessThan(-60)
    expect(under.at(-1)![0]).toBe(TODAY)
  })

  test('something that never fell has none', () => {
    expect(fallsBlock({ title: 'x' }, daily([1, 2, 3, 4]))).toBeNull()
  })
})

describe('together or not', () => {
  const steps = Array.from({ length: 90 }, (_, i) => Math.sin(i * 1.7) * 3)
  const along = (times: number) => steps.map((step) => 100 + step * times)
  const draft = { kind: 'matrix' as const, title: 'x', symbols: [] }

  test('one with itself, the same both ways, and the other way round', () => {
    const block = matrixBlock(draft, [
      one('A', along(1), { side: 'member' }),
      one('B', along(1.1), { side: 'member' }),
      one('C', along(-1), { side: 'member' }),
    ])!
    const { values } = block
    expect(values.map((row, i) => row[i])).toEqual([1, 1, 1])
    expect(values[0][1]).toBeGreaterThan(0.95)
    expect(values[0][2]).toBeLessThan(-0.95)
    expect(values[1][0]).toBe(values[0][1])
  })

  test('one without days in common with any of them is not a row', () => {
    const rows = [one('A', along(1)), one('B', along(2)), one('C', along(3))]
    expect(
      matrixBlock(draft, [...rows, one('NEW', [1, 2, 3])])?.rows.map(
        ({ symbol }) => symbol,
      ),
    ).toEqual(['A', 'B', 'C'])
    expect(matrixBlock(draft, rows.slice(1))).toBeNull()
  })
})

describe('what came after', () => {
  const day = (ago: number) => TODAY - ago * DAY

  test('it starts from the close before the day', () => {
    // 100 until the evening before, 110 on the day, 121 the day after.
    const closes = [...flat(60), 110, 121, ...flat(38, 121)]
    const block = afterBlock(
      {
        kind: 'after',
        title: 'x',
        days: [
          { day: day(70), text: 'First' },
          { day: day(39), text: 'Second' },
        ],
      },
      daily(closes),
    )!
    expect(block.rows.map(({ text }) => text)).toEqual(['Second', 'First'])
    const [{ path }] = block.rows
    expect(path[block.start]).toBe(0)
    expect(path.slice(block.start, block.start + 3)).toEqual([0, 10, 21])
    expect(block.steps.map(({ bars }) => bars)).toEqual([2, 7, 30])
    expect(path).toHaveLength(block.start + 31)
  })

  test('a stock has five days in a week, and one day is no habit', () => {
    const weekdays = daily(flat(200)).filter(
      ({ ts }) => ![0, 6].includes(new Date(ts).getUTCDay()),
    )
    const days = [day(90), day(60)].map((at) => ({ day: at, text: '' }))
    const draft = { kind: 'after' as const, title: 'x', days }
    expect(afterBlock(draft, weekdays)?.steps.map(({ bars }) => bars)).toEqual([
      2, 5, 21,
    ])
    expect(afterBlock({ ...draft, days: days.slice(1) }, weekdays)).toBeNull()
  })

  test('a day it has no prices for is left out, and one still to come', () => {
    const days = [day(900), day(50), day(20), day(-3)].map((at) => ({
      day: at,
      text: '',
    }))
    const block = afterBlock(
      { kind: 'after', title: 'x', days },
      daily(flat(80)),
    )
    expect(block?.rows.map(({ at }) => at)).toEqual([day(20), day(50)])
  })
})

describe('how far in a day', () => {
  test('every day is in a bar, also the wild ones', () => {
    let price = 100
    const closes = Array.from({ length: 300 }, (_, i) => {
      price *= 1 + (i === 150 ? 0.9 : Math.sin(i * 2.3) * 0.03)
      return price
    })
    const block = swingsBlock({ title: 'x' }, daily(closes))!
    expect(block.days).toBe(299)
    expect(block.bars.reduce((sum, { days }) => sum + days, 0)).toBe(299)
    expect(block.bars.at(-1)!.days).toBeGreaterThan(0)
    expect(block.usual[0]).toBeGreaterThan(-3.01)
    expect(block.usual[1]).toBeLessThan(3.01)
    expect(block.bars.length % 2).toBe(0)
    expect(block.bars[block.bars.length / 2].from).toBe(0)
  })

  test('a dollar that is a dollar every day has no swings', () => {
    expect(swingsBlock({ title: 'x' }, daily(flat(200, 1)))).toBeNull()
    expect(swingsBlock({ title: 'x' }, wave(30, 1, 2))).toBeNull()
  })
})

describe('at which prices', () => {
  test('most of it is where most of it was traded', () => {
    // Forty days at 50, two hundred at 100, forty at 150.
    const bars = daily([...flat(40, 50), ...flat(200, 100), ...flat(40, 150)])
    const block = profileBlock({ title: 'x' }, bars)!
    const shares = block.shelves.reduce((sum, { share }) => sum + share, 0)
    expect(shares).toBeCloseTo(1, 2)
    const [low, high] = block.most
    expect(low).toBeLessThanOrEqual(100)
    expect(high).toBeGreaterThan(100)
    expect(high - low).toBeLessThan(10)
    expect(block.closes.length).toBeLessThanOrEqual(180)
  })

  test('without volume, or without a price that moved, there is none', () => {
    const quiet = daily(
      Array.from({ length: 100 }, (_, i) => 100 + i),
      () => 0,
    )
    expect(profileBlock({ title: 'x' }, quiet)).toBeNull()
    expect(profileBlock({ title: 'x' }, daily(flat(100)))).toBeNull()
  })
})

describe('what the writer reads of the years', () => {
  test('the same falls and years as the drawings, in figures', () => {
    const facts = yearsFacts(wave(400, 50, 100))!
    expect(facts.highestClose).toBeCloseTo(100, 0)
    expect(facts.deepestFalls[0].percent).toBeCloseTo(-50, 0)
    expect(facts.percentByYear).toHaveLength(2)
    expect(yearsFacts(wave(100, 50, 100))).toBeNull()
  })
})
