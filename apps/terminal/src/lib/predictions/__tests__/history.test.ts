// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { askSince, closesUntilNow } from '../history'

const DAY = 86_400_000
const today = Date.UTC(2026, 11, 30)
/** Ten in the morning. */
const now = today + 10 * 3_600_000
const week = { limit: 7, intervalMs: DAY }
const day = (ago: number, close: number) => ({ ts: today - ago * DAY, close })

describe('what a chart of an answer asks for', () => {
  it('begins that long ago, with room for the one that is open now', () => {
    const { limit, startTs } = askSince(week, now)
    expect(startTs).toBe(now - 7 * DAY)
    // From the candle that was open then to the one of now, even when a moment
    // has gone by and another one has begun.
    const from = Math.floor(startTs / DAY)
    const to = Math.floor((now + DAY - 1) / DAY)
    expect(limit).toBeGreaterThanOrEqual(to - from + 1)
  })
})

describe('the closes of a line', () => {
  it('are one a day, and a quiet day has that of the day before', () => {
    expect(closesUntilNow([day(4, 0.2), day(1, 0.3)], week, now)).toEqual([
      0.2, 0.2, 0.2, 0.3, 0.3,
    ])
  })

  it('begin with what it cost when the line begins', () => {
    const candles = [day(20, 0.1), day(9, 0.15), day(2, 0.3)]
    expect(closesUntilNow(candles, week, now)).toEqual([
      0.15, 0.15, 0.15, 0.15, 0.3, 0.3, 0.3,
    ])
  })

  it('stay as they are when somebody traded every day', () => {
    const each = [6, 5, 4, 3, 2, 1, 0]
    const candles = each.map((ago) => day(ago, ago / 10)).reverse()
    expect(closesUntilNow(candles, week, now)).toEqual(
      each.map((ago) => ago / 10),
    )
  })

  it('are none where there is no price', () => {
    expect(closesUntilNow([], week, now)).toEqual([])
    expect(closesUntilNow([day(1, NaN)], week, now)).toEqual([])
  })
})
