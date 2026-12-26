// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  endOfDate,
  endOfDay,
  nextCloseOf,
  outByDay,
  outByPrice,
  settleGoodUntil,
} from '../good-until'
import { DAY, TODAY, askOf, daily } from './fixtures'
import type { GoodUntil } from '../report'

const now = TODAY + 10 * 3_600_000
const ref = { cls: 'spot', market: 'okx', id: 'SOL-USDT' } as const
const price = { ref, pair: 'SOL-USDT', frame: '1d', last: 61 } as const

describe('how long an answer holds', () => {
  const settle = (
    proposed: Parameters<typeof settleGoodUntil>[1],
    more: Partial<Parameters<typeof settleGoodUntil>[2]> = {},
  ) => settleGoodUntil(askOf(), proposed, { now, price, ...more })

  test('a chart for two weeks, whatever the writer thinks', () => {
    expect(settle({}).day).toBe(endOfDay(now + 14 * DAY))
    expect(settle({ until: TODAY + 90 * DAY, why: 'The Fed decides' })).toEqual(
      {
        day: endOfDay(now + 14 * DAY),
        because: 'age',
      },
    )
  })

  test('shorter when something is decided before that', () => {
    const until = TODAY + 5 * DAY
    expect(settle({ until, why: 'The Fed decides' })).toEqual({
      day: endOfDate(until),
      because: 'event',
      event: 'The Fed decides',
    })
    // A day without a reason is a guess.
    expect(settle({ until }).because).toBe('age')
    // It is over already.
    expect(settle({ until: TODAY - DAY, why: 'x' }).because).toBe('age')
  })

  test('a company until its next numbers', () => {
    const numbersAt = TODAY + 8 * DAY
    expect(settle({}, { numbersAt })).toMatchObject({
      day: endOfDate(numbersAt),
      because: 'numbers',
    })
  })

  test('a price ends it only from the side it is on, and near enough', () => {
    expect(settle({ above: 72, below: 55 }).price).toEqual({
      ref,
      pair: 'SOL-USDT',
      frame: '1d',
      above: 72,
      below: 55,
    })
    expect(settle({ above: 60, below: 70 }).price).toBeUndefined()
    expect(settle({ above: 7_200, below: 55 }).price).toMatchObject({
      below: 55,
    })
    expect(settle({ above: 72 }, { price: null }).price).toBeUndefined()
  })
})

describe('whether it still does', () => {
  const good: GoodUntil = {
    day: endOfDay(now + 14 * DAY),
    because: 'age',
    price: { ref, pair: 'SOL-USDT', frame: '1d', above: 72, below: 55 },
  }

  test('its last day counts, the one after does not', () => {
    expect(outByDay(good, good.day)).toBeNull()
    expect(outByDay(good, good.day + 1)).toEqual({ at: good.day, by: 'day' })
  })

  test('the first close past a limit ends it', () => {
    const bars = daily([61, 73, 50], undefined, TODAY + 2 * DAY)
    expect(outByPrice(good, bars, now, TODAY + 3 * DAY)).toEqual({
      at: TODAY + 2 * DAY,
      by: 'above',
      close: 73,
    })
  })

  test('a wick, an open candle and an old one do not', () => {
    const wick = daily([61], undefined, TODAY).map((bar) => ({
      ...bar,
      high: 80,
    }))
    expect(outByPrice(good, wick, now, TODAY + 2 * DAY)).toBeNull()
    // Not closed yet.
    expect(outByPrice(good, daily([80]), now, now + 60_000)).toBeNull()
    // Closed before the report was written.
    expect(
      outByPrice(
        good,
        daily([80], undefined, TODAY - DAY),
        now,
        TODAY + 2 * DAY,
      ),
    ).toBeNull()
  })

  test('looks again when the next candle closes', () => {
    expect(nextCloseOf(good, now)).toBe(TODAY + DAY)
    expect(nextCloseOf({ day: 0, because: 'age' }, now)).toBeNull()
  })
})
