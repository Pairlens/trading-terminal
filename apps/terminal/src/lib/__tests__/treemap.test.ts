// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { treemap } from '../treemap'

const VALUES = [96.2, 37.75, 29.8, 29.57, 22.48, 15.47, 15.06, 14.36, 12.76]

describe('treemap', () => {
  test('every area is in proportion to its value', () => {
    const rects = treemap(VALUES, 754, 470)
    const total = VALUES.reduce((a, b) => a + b, 0)
    rects.forEach((rect, i) => {
      expect(rect.width * rect.height).toBeCloseTo(
        (VALUES[i] / total) * 754 * 470,
        3,
      )
    })
  })

  test('tiles stay inside the box and do not overlap', () => {
    const rects = treemap(VALUES, 754, 470)
    for (const [i, a] of rects.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(0)
      expect(a.y).toBeGreaterThanOrEqual(0)
      expect(a.x + a.width).toBeLessThanOrEqual(754.001)
      expect(a.y + a.height).toBeLessThanOrEqual(470.001)
      for (const b of rects.slice(i + 1)) {
        const apart =
          a.x + a.width <= b.x + 0.001 ||
          b.x + b.width <= a.x + 0.001 ||
          a.y + a.height <= b.y + 0.001 ||
          b.y + b.height <= a.y + 0.001
        expect(apart).toBe(true)
      }
    }
  })

  test('nobody is a sliver', () => {
    for (const { width, height } of treemap(VALUES, 754, 470)) {
      expect(Math.max(width / height, height / width)).toBeLessThan(3)
    }
  })

  test('nothing to size is an empty tile, not a NaN one', () => {
    expect(treemap([5, 0, -1], 100, 100)).toEqual([
      { x: 0, y: 0, width: 100, height: 100 },
      { x: 0, y: 0, width: 0, height: 0 },
      { x: 0, y: 0, width: 0, height: 0 },
    ])
    expect(treemap([], 100, 100)).toEqual([])
    expect(treemap([1], 0, 100)[0].width).toBe(0)
  })
})
