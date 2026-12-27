// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  decadesBetween,
  placeNotes,
  shortNumber,
  spread,
  ticksBetween,
  tilesIn,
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

describe('a room cut into tiles', () => {
  const values = [30, 20, 15, 12, 10, 6, 4, 2, 1]
  const tiles = tilesIn(values, 600, 300)

  test('each is as large as its share, and all of them fill it', () => {
    tiles.forEach(({ width, height }, i) =>
      expect(width * height).toBeCloseTo((values[i] / 100) * 600 * 300, 3),
    )
  })

  test('none leaves the room or covers another', () => {
    for (const [i, a] of tiles.entries()) {
      expect(a.left).toBeGreaterThanOrEqual(-0.001)
      expect(a.top).toBeGreaterThanOrEqual(-0.001)
      expect(a.left + a.width).toBeLessThanOrEqual(600.001)
      expect(a.top + a.height).toBeLessThanOrEqual(300.001)
      for (const b of tiles.slice(i + 1))
        expect(
          a.left + a.width <= b.left + 0.001 ||
            b.left + b.width <= a.left + 0.001 ||
            a.top + a.height <= b.top + 0.001 ||
            b.top + b.height <= a.top + 0.001,
        ).toBe(true)
    }
  })

  test('nothing is a thin strip', () => {
    for (const { width, height } of tiles)
      expect(Math.max(width / height, height / width)).toBeLessThan(3)
  })

  test('no room and no values are no tiles', () => {
    expect(tilesIn([1, 2], 0, 300)).toEqual([])
    expect(tilesIn([0, 0], 600, 300)).toEqual([])
  })
})

test('a figure is shortened only where nobody would miss it', () => {
  expect(shortNumber(130.5, 'en')).toBe('130.5')
  expect(shortNumber(9_876, 'en')).toBe('9,876')
  expect(shortNumber(41_234, 'en')).toBe('41.2K')
  expect(shortNumber(-8_123_000, 'en')).toBe('-8.12M')
})
