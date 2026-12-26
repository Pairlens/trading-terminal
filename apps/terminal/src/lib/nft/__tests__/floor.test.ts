// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { floorByDay, moveOver, moveToday } from '../floor'
import type { NftPriceSeries, NftSeriesBasis } from '@pairlens/shared/nft-types'

const DAY = 86_400_000
const NOW = 1_798_000_000_000

function series(
  points: Array<[daysAgo: number, price: number]>,
  basis: NftSeriesBasis = 'floor',
): NftPriceSeries {
  return {
    basis,
    priceCurrency: 'ETH',
    points: points.map(([ago, price]) => ({
      timestampMs: NOW - ago * DAY,
      ...(basis === 'floor' ? { floorPrice: price } : { averagePrice: price }),
    })),
  }
}

describe('one value a day', () => {
  test('days nothing moved keep the last floor', () => {
    const days = floorByDay(
      series([
        [4.5, 10],
        [1.5, 8],
      ]),
      NOW,
      undefined,
      6,
    )
    expect(days.map((day) => day.price)).toEqual([10, 10, 10, 8, 8])
  })

  test('the line ends on the number printed beside it', () => {
    const days = floorByDay(series([[4, 10]]), NOW, 9, 5)
    expect(days.at(-1)?.price).toBe(9)
    expect(moveOver(days)).toBeCloseTo(-0.1)
  })

  test('a day of average fills is never overwritten with a floor', () => {
    const days = floorByDay(series([[3, 10]], 'sales'), NOW, 4, 4)
    expect(days.at(-1)?.price).toBe(10)
  })

  test('one day is not a line', () => {
    expect(floorByDay(series([[0, 10]]), NOW)).toEqual([])
    expect(floorByDay(null, NOW)).toEqual([])
  })
})

describe('the move of the last day', () => {
  test('is measured from the floor that stood a day ago', () => {
    const floor = series([
      [9, 20],
      [0.2, 21],
    ])
    expect(moveToday(floor, NOW)).toBeCloseTo(0.05)
    expect(moveToday(floor, NOW, 22)).toBeCloseTo(0.1)
  })

  test('a floor nobody touched did not move', () => {
    expect(moveToday(series([[9, 20]]), NOW)).toBe(0)
  })

  test('is unknown from sales, and unknown for something listed today', () => {
    expect(moveToday(series([[9, 20]], 'sales'), NOW)).toBeUndefined()
    expect(moveToday(series([[0.5, 20]]), NOW)).toBeUndefined()
  })
})
