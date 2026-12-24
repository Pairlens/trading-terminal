// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  formatPoints,
  formatProbability,
  nameFitsBar,
  oddsLines,
} from '../odds-lines'

const ends = (path: string | undefined) => {
  const points = (path ?? '').split(/[ML]/).filter(Boolean)
  return [points[0], points[points.length - 1]].map((p) =>
    p.split(' ').map(Number),
  )
}

describe('oddsLines', () => {
  test('two answers share one scale that starts at zero', () => {
    const [leader, other] = oddsLines(
      [
        { closes: [0.4, 0.8], now: null },
        { closes: [0.4, 0.2], now: null },
      ],
      2,
      100,
      100,
    )
    const [[, leaderStart], [, leaderEnd]] = ends(leader?.path)
    const [[, otherStart], [, otherEnd]] = ends(other?.path)
    expect(leaderStart).toBe(otherStart)
    // The top of the scale is the best answer, and 0.2 stands a quarter up.
    expect(leaderEnd).toBe(4)
    expect(otherEnd).toBe(73)
  })

  test('an answer listed late starts late, and all of them end together', () => {
    const [old, late] = oddsLines(
      [
        { closes: [0.1, 0.2, 0.3, 0.4, 0.5], now: null },
        { closes: [0.3, 0.4], now: null },
      ],
      5,
      100,
      100,
    )
    expect(ends(old?.path)[0][0]).toBe(0)
    expect(ends(late?.path)[0][0]).toBe(75)
    expect(ends(old?.path)[1][0]).toBe(100)
    expect(ends(late?.path)[1][0]).toBe(100)
  })

  test('the line ends on the number the row shows', () => {
    const closes = [0.2, 0.3, 0.3]
    const other = { closes: [0.5, 0.5, 0.5], now: null }
    const [stale] = oddsLines([{ closes, now: null }, other], 3, 100, 100)
    const [fresh] = oddsLines([{ closes, now: 0.5 }, other], 3, 100, 100)
    expect(fresh!.y).toBeLessThan(stale!.y)
  })

  test('a lone quiet line does not fill the box with noise', () => {
    const [line] = oddsLines([{ closes: [0.5, 0.501], now: null }], 2, 100, 100)
    const [[, start], [, end]] = ends(line?.path)
    expect(Math.abs(start - end)).toBeLessThan(5)
  })

  test('no history is no line, and does not move the others', () => {
    const [none, line] = oddsLines(
      [
        { closes: [], now: 0.9 },
        { closes: [0.1, 0.2], now: null },
      ],
      2,
      100,
      100,
    )
    expect(none).toBeNull()
    expect(line).not.toBeNull()
  })
})

describe('the words on a card', () => {
  test('a live contract is never written as decided', () => {
    expect(formatProbability(0.0004)).toBe('<0.1%')
    expect(formatProbability(0.9996)).toBe('>99.9%')
    expect(formatProbability(0.845)).toBe('84.5%')
    expect(formatProbability(1)).toBe('100%')
  })

  test('a move says its direction, and nothing when the venue has none', () => {
    expect(formatPoints(0.042)).toBe('+4.2')
    expect(formatPoints(-0.08)).toBe('-8.0')
    expect(formatPoints(-0.0001)).toBe('0.0')
    expect(formatPoints(undefined)).toBeNull()
  })

  test('a name goes inside its bar only when all of it fits', () => {
    expect(nameFitsBar('OpenAI', 140)).toBe(true)
    expect(nameFitsBar('San Francisco 49ers', 63)).toBe(false)
  })
})
