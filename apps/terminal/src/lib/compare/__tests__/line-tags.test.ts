// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { ownScaleY, placeTags } from '../line-tags'

describe('placeTags', () => {
  test('leaves tags alone that have room', () => {
    expect(placeTags([10, 80, 40], 20, 200)).toEqual([10, 80, 40])
  })

  test('moves the lower of two apart, in the order they were given', () => {
    expect(placeTags([52, 50], 20, 200)).toEqual([70, 50])
  })

  test('tags at the same height keep their order', () => {
    expect(placeTags([50, 50, 50], 20, 200)).toEqual([50, 70, 90])
  })

  test('nobody leaves the chart', () => {
    expect(placeTags([-30], 20, 200)).toEqual([0])
    expect(placeTags([190, 195], 20, 200)).toEqual([160, 180])
  })

  test('with more than fit, none goes above the top', () => {
    const tops = placeTags([10, 20, 30, 40], 20, 60)
    expect(Math.min(...tops)).toBe(0)
    expect(Math.max(...tops)).toBe(40)
  })
})

describe('ownScaleY', () => {
  const bars = [
    { ts: 0, open: 1, high: 900, low: 1, close: 5, volume: 0 },
    { ts: 10, open: 10, high: 30, low: 10, close: 20, volume: 0 },
    { ts: 20, open: 20, high: 20, low: 15, close: 18, volume: 0 },
  ]
  const span = { from: 10, to: 20 }
  const box = { height: 110, inverted: false, logarithmic: false }

  test('fills the chart with what is in view, with a little air', () => {
    expect(ownScaleY(bars, span, 30, box)).toBeCloseTo(5)
    expect(ownScaleY(bars, span, 20, box)).toBeCloseTo(55)
    expect(ownScaleY(bars, span, 10, box)).toBeCloseTo(105)
  })

  test('upside down', () => {
    expect(ownScaleY(bars, span, 30, { ...box, inverted: true })).toBeCloseTo(
      105,
    )
  })

  test('logarithmic puts the geometric mean in the middle', () => {
    expect(
      ownScaleY(bars, span, Math.sqrt(300), { ...box, logarithmic: true }),
    ).toBeCloseTo(55)
  })

  test('a price that never moved runs through the middle', () => {
    const flat = [{ ts: 10, open: 1, high: 1, low: 1, close: 1, volume: 0 }]
    expect(ownScaleY(flat, span, 1, box)).toBe(55)
  })
})
