// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import {
  correlate,
  correlationMatrix,
  dailyMoves,
  independentBets,
  sameWay,
} from '../correlation'

const DAY = 86_400_000
const closes = (values: Array<number>, from = 0) =>
  values.map((close, i) => ({ ts: (from + i) * DAY, close }))
/** Repeatable, and nothing like a line. */
const wave = (seed: number) =>
  Array.from({ length: 31 }, (_, i) => 100 + 10 * Math.sin(i * seed + seed))

describe('correlate', () => {
  it('is 1 with itself and -1 with its mirror', () => {
    const moves = dailyMoves(closes(wave(1.7)))
    const mirror = new Map([...moves].map(([day, move]) => [day, -move]))
    expect(correlate(moves, moves)).toBeCloseTo(1, 10)
    expect(correlate(moves, mirror)).toBeCloseTo(-1, 10)
  })

  it('compares the same days, not the same places in two lists', () => {
    const all = dailyMoves(closes(wave(1.7)))
    const late = dailyMoves(closes(wave(1.7).slice(8), 8))
    expect(correlate(all, late)).toBeCloseTo(1, 10)
  })

  it('refuses to answer from a handful of days or a price that never moved', () => {
    const moves = dailyMoves(closes(wave(1.7)))
    expect(correlate(moves, dailyMoves(closes([1, 2, 3, 4])))).toBeNull()
    expect(
      correlate(moves, dailyMoves(closes(Array.from({ length: 31 }, () => 1)))),
    ).toBeNull()
  })
})

describe('independentBets', () => {
  it('counts coins that move as one as one bet', () => {
    const moves = dailyMoves(closes(wave(1.7)))
    const matrix = correlationMatrix([moves, moves, moves])
    expect(independentBets(matrix, [0, 1, 2])).toBeCloseTo(1, 10)
    expect(independentBets(matrix, [0])).toBe(1)
    expect(independentBets(matrix, [])).toBe(0)
  })

  it('counts unrelated coins one by one', () => {
    const apart = [
      [1, 0, 0],
      [0, 1, null],
      [0, null, 1],
    ]
    expect(independentBets(apart, [0, 1, 2])).toBe(3)
  })
})

describe('sameWay', () => {
  it('counts the days both went up or both went down', () => {
    const a = new Map([
      [1, 0.1],
      [2, -0.1],
      [3, 0.1],
      [4, 0.1],
    ])
    const b = new Map([
      [1, 0.2],
      [2, -0.3],
      [3, -0.1],
    ])
    expect(sameWay(a, b)).toEqual({ days: 2, of: 3 })
  })
})
