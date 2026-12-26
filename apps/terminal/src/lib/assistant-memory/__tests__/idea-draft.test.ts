// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import {
  firstIdea,
  flipIdea,
  ideaRuler,
  numberChanged,
  priceStep,
  toStep,
} from '../idea-draft'
import { IDEA_LIFE_MS, readIdea } from '../memory'
import type { Idea } from '../memory'

const NOW = Date.UTC(2026, 11, 26, 9)

const LONG: Idea = {
  ref: 'spot:bitget:SOL-USDT',
  symbol: 'SOL',
  side: 'long',
  startsAt: { price: 63, when: 'above' },
  wrongAt: 56,
  timeframe: '4h',
  until: NOW + IDEA_LIFE_MS,
  tell: true,
}

const widths = (idea: Idea, now: number | null) =>
  ideaRuler(idea, now).parts.map(({ kind }) => kind)

test('one step of the hand suits the price', () => {
  expect(priceStep(63)).toBeCloseTo(0.1)
  expect(priceStep(45_500)).toBe(100)
  expect(toStep(63.07)).toBe(63.1)
  // No 0.30000000000000004 in a field.
  expect(String(toStep(0.0000123456))).toBe('0.0000123')
})

describe('a new idea', () => {
  test('makes sense at any price', () => {
    for (const price of [0.0000071, 0.62, 61.2, 1530, 45_812.5]) {
      const idea = firstIdea(
        { ref: LONG.ref, symbol: 'SOL', price },
        '15m',
        ['1h', '4h'],
        NOW,
      )
      expect(readIdea(idea)).toEqual(idea)
      expect(idea.timeframe).toBe('1h')
    }
  })

  test('turned round it is the mirror, and still makes sense', () => {
    const short = flipIdea(LONG, 61)
    expect(short).toMatchObject({
      side: 'short',
      startsAt: { price: 59, when: 'below' },
      wrongAt: 66,
    })
    expect(readIdea(short)).toEqual(short)
    expect(flipIdea(short, 61)).toEqual(LONG)
  })

  test('far away it does not turn into a price under zero', () => {
    const far = flipIdea(
      { ...LONG, startsAt: { price: 200, when: 'above' } },
      61,
    )
    expect(readIdea(far)).toEqual(far)
  })
})

describe('the line of prices', () => {
  test('wrong on the left of a long, on the right of a short', () => {
    expect(widths(LONG, 61)).toEqual(['wrong', 'between', 'on'])
    expect(widths(flipIdea(LONG, 61), 61)).toEqual(['on', 'between', 'wrong'])
  })

  test('one bought on a dip is on next to where it is wrong', () => {
    const dip: Idea = { ...LONG, startsAt: { price: 58, when: 'below' } }
    expect(widths(dip, 61)).toEqual(['wrong', 'on', 'between'])
  })

  test('adds up, and the price stays on it', () => {
    for (const now of [1, 56, 60, 63, 900, null]) {
      const { parts, at } = ideaRuler(LONG, now)
      const sum = parts.reduce((total, { width }) => total + width, 0)
      expect(sum).toBeCloseTo(100)
      if (now === null) expect(at.now).toBeNull()
      else {
        expect(at.now).toBeGreaterThanOrEqual(3)
        expect(at.now).toBeLessThanOrEqual(97)
      }
    }
  })

  test('there is one for a position they hold already', () => {
    for (const now of [56, 61, null]) {
      const { parts, at } = ideaRuler({ ...LONG, startsAt: null }, now)
      expect(parts.every(({ width }) => Number.isFinite(width))).toBe(true)
      expect(at.start).toBeNull()
    }
  })
})

test('the number that changed, when it is only one', () => {
  expect(numberChanged('Risk 1% a trade', 'Risk 2% a trade')).toEqual({
    from: '1%',
    to: '2%',
  })
  expect(numberChanged('Risk 1% a trade', 'Risk 1% a day')).toBeNull()
  expect(numberChanged('1% and 3 trades', '2% and 5 trades')).toBeNull()
  expect(numberChanged('No weekends', 'Risk 2%')).toBeNull()
})
