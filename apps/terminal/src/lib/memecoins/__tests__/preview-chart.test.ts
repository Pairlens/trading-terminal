// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  CHART_HEIGHT,
  CHART_WIDTH,
  barPaths,
  fillBars,
  linePaths,
} from '../preview-chart'

const MINUTE = 60_000
const T0 = 1_798_228_680_000
const bar = (minute: number, open: number, close: number) => ({
  time: T0 + minute * MINUTE,
  open,
  high: Math.max(open, close),
  low: Math.min(open, close),
  close,
})

describe('fillBars', () => {
  test('a quiet stretch is flat at the last price', () => {
    const bars = fillBars(
      { barMs: MINUTE, bars: [bar(0, 1, 2), bar(3, 2, 3)] },
      T0 + 5 * MINUTE,
    )
    expect(bars).toEqual([
      [1, 2, 1, 2],
      [2, 2, 2, 2],
      [2, 2, 2, 2],
      [2, 3, 2, 3],
      [3, 3, 3, 3],
      [3, 3, 3, 3],
    ])
  })

  test('sixty at most, starting from what it was worth before them', () => {
    const bars = fillBars(
      { barMs: MINUTE, bars: [bar(0, 1, 2), bar(1, 2, 9), bar(95, 9, 8)] },
      T0 + 100 * MINUTE,
    )
    expect(bars).toHaveLength(60)
    expect(bars[0]).toEqual([9, 9, 9, 9])
    expect(bars.at(-1)).toEqual([8, 8, 8, 8])
  })

  test('a bar the feed dates a moment ahead is still drawn', () => {
    const bars = fillBars(
      { barMs: 1000, bars: [{ ...bar(0, 1, 2), time: T0 + 2000 }] },
      T0,
    )
    expect(bars).toHaveLength(1)
  })

  test('nothing traded is nothing drawn', () => {
    expect(fillBars({ barMs: MINUTE, bars: [] }, T0)).toEqual([])
  })
})

/** Every y in a path. */
const heights = (path: string) =>
  [...path.matchAll(/M[\d.]+ ([\d.]+)h[\d.]+V([\d.]+)/g)].flatMap((m) => [
    Number(m[1]),
    Number(m[2]),
  ])

describe('barPaths', () => {
  test('stays inside its box and splits what rose from what fell', () => {
    const { up, down } = barPaths([
      [1, 4, 0.5, 3],
      [3, 3.2, 1, 1.5],
      [1.5, 1.5, 1.5, 1.5],
    ])
    expect(up.match(/z/g)).toHaveLength(3)
    expect(down.match(/z/g)).toHaveLength(2)
    for (const y of heights(up + down)) {
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(CHART_HEIGHT)
    }
  })

  test('one per cent does not look like a rocket', () => {
    const { up } = barPaths([[1, 1.01, 1, 1.01]])
    const [top, bottom] = heights(up)
    expect(bottom - top).toBeLessThan(CHART_HEIGHT * 0.12)
  })

  test('a price that never moved is a line, not a division by zero', () => {
    const { up } = barPaths([[2, 2, 2, 2]])
    expect(up).not.toContain('NaN')
    expect(barPaths([[0, 0, 0, 0]]).up).not.toContain('NaN')
  })
})

describe('linePaths', () => {
  test('runs from edge to edge', () => {
    const { line, area, rising } = linePaths([3, 1, 2])
    expect(line.startsWith('M0.0 ')).toBe(true)
    expect(line).toContain(`${CHART_WIDTH}.0 `)
    expect(area.endsWith(`L0 ${CHART_HEIGHT}z`)).toBe(true)
    expect(rising).toBe(false)
  })
})
