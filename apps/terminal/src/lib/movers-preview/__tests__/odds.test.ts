// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { isWideGap, oddsDay, paysBack, pointsText, readOdds } from '../odds'
import type { Candle } from '@pairlens/shared/types'

const HOUR = 3_600_000
const NOW = 1_000 * HOUR
const bar = (hoursAgo: number, close: number) =>
  ({ ts: NOW - hoursAgo * HOUR, close }) as Candle

describe('oddsDay', () => {
  test('carries an answer through the hours nobody traded in', () => {
    const { hours } = oddsDay([bar(30, 0.4), bar(6, 0.6)], 0.6, NOW)
    expect(hours).toHaveLength(25)
    expect(hours[0]).toBe(40)
    expect(hours.at(-1)).toBe(60)
  })

  test('finds the hour that did it', () => {
    const { biggest, hours } = oddsDay([bar(30, 0.4), bar(6, 0.6)], 0.61, NOW)
    expect(biggest!.points).toBeCloseTo(20)
    expect(hours[biggest!.index]).toBe(60)
    expect(hours[biggest!.index - 1]).toBe(40)
  })

  test('a market of this morning has no day ago', () => {
    const { hours, weekAgo } = oddsDay([bar(3, 0.5)], 0.5, NOW)
    expect(hours.length).toBeLessThan(5)
    expect(weekAgo).toBeNull()
  })
})

describe('readOdds', () => {
  const quiet = {
    biggest: { index: 3, at: 0, points: 2 },
    gap: 1,
    move: 12,
    now: NOW,
    startsAt: undefined,
  }

  test('a game that is on comes first', () => {
    const on = { ...quiet, startsAt: NOW - HOUR }
    expect(readOdds(on)).toEqual({ tone: 'one', kind: 'live' })
    expect(readOdds({ ...on, gap: 6 }).tone).toBe('bad')
    expect(readOdds({ ...quiet, startsAt: NOW + HOUR }).kind).toBe('walk')
  })

  test('then a gap that eats what there is to win', () => {
    expect(readOdds({ ...quiet, gap: 4 }).kind).toBe('gap')
    expect(isWideGap(null)).toBe(false)
  })

  test('a jump is one hour with at least half of the day in it', () => {
    const hour = (points: number) => ({ ...quiet.biggest, points })
    expect(readOdds({ ...quiet, biggest: hour(7) }).kind).toBe('jump')
    expect(readOdds({ ...quiet, biggest: hour(-7) }).kind).toBe('jump')
    expect(readOdds({ ...quiet, biggest: hour(5) }).kind).toBe('walk')
    expect(readOdds({ ...quiet, move: 3, biggest: hour(2) }).kind).toBe('walk')
    expect(readOdds({ ...quiet, biggest: null }).kind).toBe('walk')
  })
})

test('never a nought for what can still happen', () => {
  expect(pointsText(0.4)).toBe('<1')
  expect(pointsText(99.6)).toBe('>99')
  expect(pointsText(0)).toBe('0')
  expect(pointsText(72.4)).toBe('72')
})

test('what a hundred dollars comes back as', () => {
  expect(paysBack(0.25)).toBe(400)
  expect(paysBack(0.75)).toBe(133)
})
