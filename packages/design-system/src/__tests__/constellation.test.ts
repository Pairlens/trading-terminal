// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { constellation, milestones } from '../constellation'
import type { Place } from '../constellation'

const BAR: Place = {
  width: 126,
  height: 44,
  star: { x: 81, y: 22.3 },
  words: { left: 14, top: 14, right: 112, bottom: 30 },
  unit: 1,
  tall: false,
}
const MENU: Place = {
  width: 390,
  height: 560,
  star: { x: 246, y: 494 },
  words: { left: 20, top: 470, right: 310, bottom: 516 },
  unit: 2.2,
  tall: true,
}

describe.each([
  ['in the top bar', BAR],
  ['over the menu of a phone', MENU],
])('the constellation %s', (_, place) => {
  const { points, at } = constellation(place)
  const { words, width, height, star } = place

  test('goes through the star of the link', () => {
    expect(points[at]).toEqual(star)
  })

  test('is a chart that goes up', () => {
    const along = points.map(({ x }) => x)
    expect(along).toEqual([...along].sort((a, b) => a - b))
    expect(points.at(-1)!.y).toBeLessThan(points[0].y)
  })

  test('stays in the sky and clear of the words', () => {
    for (const { x, y } of points.filter((__, n) => n !== at)) {
      expect(x > 0 && x < width && y > 0 && y < height).toBe(true)
      expect(y < words.top || y > words.bottom || x > words.right).toBe(true)
    }
  })

  test('meets its stars one after the other, all before the end', () => {
    const met = milestones(points)
    expect(met[0]).toBe(0)
    expect(met).toEqual([...met].sort((a, b) => a - b))
    expect(met.at(-1)!).toBeLessThan(1)
  })
})
