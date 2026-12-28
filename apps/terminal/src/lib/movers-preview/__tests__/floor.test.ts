// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { judgeFloor, pricePoints } from '../floor'

describe('judgeFloor', () => {
  test('a floor that moved on a handful of sales is worth a second look', () => {
    expect(judgeFloor(4, 0.07)).toBe('one')
    expect(judgeFloor(40, 0.07)).toBe('none')
  })
  test('few sales behind a floor that stands still say nothing', () => {
    expect(judgeFloor(4, 0.001)).toBe('none')
    expect(judgeFloor(4, null)).toBe('none')
  })
  test('nobody counted them', () => {
    expect(judgeFloor(undefined, 0.07)).toBe('unknown')
  })
})

describe('pricePoints', () => {
  test('cheapest first, from one end to the other', () => {
    expect(
      pricePoints([
        ['sold', 3],
        ['offer', 1],
        ['floor', 2],
      ]),
    ).toEqual([
      { id: 'offer', price: 1, left: 0 },
      { id: 'floor', price: 2, left: 50 },
      { id: 'sold', price: 3, left: 100 },
    ])
  })
  test('leaves out what nobody said, and one alone stands in the middle', () => {
    expect(
      pricePoints([
        ['offer', null],
        ['floor', 2],
        ['sold', 0],
      ]),
    ).toEqual([{ id: 'floor', price: 2, left: 50 }])
  })
})
