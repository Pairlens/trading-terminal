// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  decadesBetween,
  placeNotes,
  spread,
  ticksBetween,
} from '../blocks/plot'

describe('ticks', () => {
  test('are round figures between the two ends', () => {
    expect(ticksBetween(47, 93, 4)).toEqual([60, 80])
    expect(ticksBetween(0.1, 0.32, 4)).toEqual([0.1, 0.2, 0.3])
    expect(ticksBetween(5, 5, 4)).toEqual([])
  })

  test('are tens of tens where figures differ that much', () => {
    expect(decadesBetween(80, 20_000)).toEqual([100, 1_000, 10_000])
    expect(decadesBetween(0.01, 1)).toEqual([0.01, 0.1, 1])
  })
})

test('tags on an edge give way until none covers another', () => {
  expect(spread([10, 12, 50], 20, 0, 100)).toEqual([10, 30, 50])
  expect(spread([95, 98], 20, 0, 100)).toEqual([80, 100])
  // The order they came in is kept in the answer.
  expect(spread([50, 10], 20, 0, 100)).toEqual([50, 10])
})

describe('words next to a point', () => {
  const room = { width: 400, height: 200 }

  test('stay inside, and off each other', () => {
    const notes = placeNotes(
      [
        { x: 395, y: 100, width: 80 },
        { x: 100, y: 100, width: 80 },
        { x: 104, y: 102, width: 80 },
      ],
      [],
      room,
    )
    expect(notes[0]?.align).toBe('right')
    expect(notes[1]).not.toBeNull()
    expect(notes[2]).not.toBeNull()
    expect(
      Math.abs(notes[1]!.top - notes[2]!.top) >= 36 ||
        notes[1]!.align !== notes[2]!.align,
    ).toBe(true)
  })

  test('are left out when there is no room for all of them', () => {
    expect(
      placeNotes([{ x: 20, y: 20, width: 300 }], [], {
        width: 100,
        height: 100,
      }),
    ).toEqual([null])
  })
})
