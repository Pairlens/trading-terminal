// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { leaningBars, lineShape } from '../shapes'

describe('lineShape', () => {
  test('rises or falls against its base, not against its first point', () => {
    expect(lineShape([10, 12, 11], { height: 80 }).rising).toBe(true)
    expect(lineShape([10, 12, 11], { height: 80, base: 13 }).rising).toBe(false)
  })

  test('a day of nothing stays near the middle', () => {
    const { endY } = lineShape([100, 100.05], { height: 80 })
    expect(Math.abs(endY - 40)).toBeLessThan(3)
  })

  test('a fixed scale puts half of it in the middle', () => {
    const { baseY, endY } = lineShape([50, 100], {
      height: 80,
      low: 0,
      high: 100,
    })
    expect(baseY).toBe(40)
    expect(endY).toBe(5)
  })

  test('odds stand still until they change', () => {
    const { line } = lineShape([10, 20], { height: 80, step: true })
    expect(line).toMatch(/^M0 [\d.]+H312\.0V[\d.]+$/)
  })
})

describe('leaningBars', () => {
  test('all of them up start at the left edge', () => {
    const { bars, zero } = leaningBars([10, 5])
    expect(zero).toBe(0)
    expect(bars).toEqual([
      { left: 0, width: 100 },
      { left: 0, width: 50 },
    ])
  })

  test('the ones that fall lean the other way', () => {
    const { bars, zero } = leaningBars([3, -1])
    expect(zero).toBe(25)
    expect(bars).toEqual([
      { left: 25, width: 75 },
      { left: 0, width: 25 },
    ])
  })

  test('the small side keeps room, and nothing is still a line', () => {
    const { bars, zero } = leaningBars([80, -0.1, 0])
    expect(zero).toBe(12)
    expect(bars[1]).toEqual({ left: 0, width: 12 })
    expect(bars[2].width).toBeGreaterThan(0)
  })
})
