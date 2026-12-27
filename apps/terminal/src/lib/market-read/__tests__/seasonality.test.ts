// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import {
  hourSeason,
  longestMonths,
  monthSeason,
  monthsFromDays,
  weekdaySeason,
} from '../seasonality'
import type { Candle } from '@pairlens/shared/types'

const candle = (ts: number, open: number, close: number): Candle => ({
  ts,
  open,
  close,
  high: Math.max(open, close),
  low: Math.min(open, close),
  volume: 1,
})
const NOW = Date.UTC(2026, 11, 27, 12)

describe('monthSeason', () => {
  const season = monthSeason(
    [
      candle(Date.UTC(2023, 10, 1), 1, 500),
      candle(Date.UTC(2023, 11, 1), 100, 110),
      candle(Date.UTC(2024, 11, 1), 100, 95),
      candle(Date.UTC(2025, 11, 1), 100, 130),
      candle(Date.UTC(2026, 10, 1), 100, 80),
      candle(Date.UTC(2026, 11, 1), 100, 50),
    ],
    NOW,
  )

  it('leaves the month still running out of the count', () => {
    expect(season.stats[11]?.of).toBe(3)
    expect(season.stats[11]?.up).toBe(2)
    expect(season.stats[11]?.move).toBeCloseTo(10, 10)
    expect(season.running?.move).toBeCloseTo(-50, 10)
  })

  it('leaves out the month the coin was listed in', () => {
    // Its first trade was at 1 and the month ended at 500.
    expect(season.stats[10]?.of).toBe(1)
    expect(season.cells.some(({ move }) => move > 100)).toBe(false)
  })

  it('knows a month that opens the evening before', () => {
    // OKX: October starts at 16:00 UTC on 30 September.
    const { cells } = monthSeason(
      [
        candle(Date.UTC(2025, 7, 31, 16), 100, 90),
        candle(Date.UTC(2025, 8, 30, 16), 100, 90),
      ],
      NOW,
    )
    expect(cells).toMatchObject([{ year: 2025, month: 9 }])
  })

  it('has nothing to say about a month it never saw', () => {
    expect(season.stats[4]).toBeNull()
    expect(season.years).toEqual([2026, 2025, 2024, 2023])
  })
})

describe('weekdaySeason', () => {
  it('starts on Monday and leaves today out', () => {
    // 21 December 2026 is a Monday, the 27th a Sunday.
    const days = [21, 22, 27].map((day) =>
      candle(Date.UTC(2026, 11, day), 100, 100 + day),
    )
    const season = weekdaySeason(days, NOW)
    expect(season[0]?.move).toBeCloseTo(21, 10)
    expect(season[1]?.move).toBeCloseTo(22, 10)
    expect(season[6]).toBeNull()
  })
})

describe('a day that opens at 16:00 UTC', () => {
  it('is the next one', () => {
    // Opens on Sunday the 20th, trades through Monday the 21st.
    const season = weekdaySeason(
      [candle(Date.UTC(2026, 11, 20, 16), 100, 103)],
      NOW,
    )
    expect(season[0]?.move).toBeCloseTo(3, 10)
    expect(season[6]).toBeNull()
  })
})

describe('longestMonths', () => {
  const months = (count: number, end = NOW) =>
    Array.from({ length: count }, (_, i) =>
      candle(end - (count - 1 - i) * 30 * 86_400_000, 100, 101),
    )

  it('keeps its own unless another goes back much further', () => {
    expect(longestMonths([months(20), months(22)], NOW)?.index).toBe(0)
    expect(longestMonths([months(20), months(90)], NOW)?.index).toBe(1)
  })

  it('refuses one that stopped years ago', () => {
    const old = months(120, Date.UTC(2022, 2, 24))
    expect(longestMonths([old, months(12)], NOW)?.index).toBe(1)
    expect(longestMonths([old], NOW)).toBeNull()
  })
})

describe('hourSeason', () => {
  it('puts each hour on the clock of whoever reads it', () => {
    const season = hourSeason(
      [candle(Date.UTC(2026, 11, 26, 23), 100, 102)],
      NOW,
      60,
    )
    expect(season[0]).toBeCloseTo(2, 10)
    expect(season[23]).toBeNull()
  })
})

describe('monthsFromDays', () => {
  it('builds each month from its days, the first one from what there is', () => {
    const days = [
      candle(Date.UTC(2026, 9, 31), 5, 6),
      candle(Date.UTC(2026, 10, 1), 10, 12),
      candle(Date.UTC(2026, 10, 30), 12, 9),
      candle(Date.UTC(2026, 11, 1), 9, 20),
    ]
    expect(
      monthsFromDays(days).map(({ ts, open, close, low }) => ({
        ts,
        open,
        close,
        low,
      })),
    ).toEqual([
      { ts: Date.UTC(2026, 9, 1), open: 5, close: 6, low: 5 },
      { ts: Date.UTC(2026, 10, 1), open: 10, close: 9, low: 9 },
      { ts: Date.UTC(2026, 11, 1), open: 9, close: 20, low: 9 },
    ])
  })
})
