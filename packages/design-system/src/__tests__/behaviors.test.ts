// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { moveBar, seenShare, shadesDown } from '../behaviors'
import type { Bar } from '../behaviors'

/** The height of a phone's screen, with the bars of its browser. */
const SCREEN = 660

describe('how much of something can be seen', () => {
  test('something small counts by its own height', () => {
    expect(seenShare(0, 200, SCREEN)).toBe(0)
    expect(seenShare(100, 200, SCREEN)).toBe(0.5)
    expect(seenShare(200, 200, SCREEN)).toBe(1)
  })

  test('something taller than the screen counts by the screen', () => {
    // A third of a long section is not enough of it, and it never gets to 60%.
    expect(seenShare(330, 2000, SCREEN)).toBe(0.5)
    expect(seenShare(660, 2000, SCREEN)).toBe(1)
  })

  test('something without a height is never seen', () => {
    expect(seenShare(0, 0, SCREEN)).toBe(0)
  })
})

describe('the top bar follows the reader', () => {
  /** Where the bar is after each of these scroll positions. */
  const scroll = (...positions: Array<number>) => {
    let bar: Bar = { place: 'flow', mark: 0 }
    return positions.map((y) => (bar = moveBar(bar, y, 72)).place)
  }

  test('it leaves with the page, not on its own', () => {
    expect(scroll(20, 72, 73, 400)).toEqual(['flow', 'flow', 'away', 'away'])
  })

  test('scrolling up a little brings it back, a shaking thumb does not', () => {
    expect(scroll(900, 890, 899, 880)).toEqual(['away', 'away', 'away', 'away'])
    expect(scroll(900, 890, 875)).toEqual(['away', 'away', 'in'])
  })

  test('scrolling on sends it off again', () => {
    expect(scroll(900, 800, 806, 809)).toEqual(['away', 'in', 'in', 'out'])
    expect(scroll(900, 800, 700, 709, 660)).toEqual([
      'away',
      'in',
      'in',
      'out',
      'in',
    ])
  })

  test('near the top it stays, and at the top it is back in its place', () => {
    expect(scroll(900, 40, 60, 0, 30)).toEqual([
      'away',
      'flow',
      'flow',
      'flow',
      'flow',
    ])
    expect(scroll(900, 800, 40, 60, 0)).toEqual([
      'away',
      'in',
      'in',
      'in',
      'flow',
    ])
  })
})

describe('the shades of the logo', () => {
  test('they drop when the pointer comes close, on the glasses too', () => {
    expect(shadesDown(false, 0, 150)).toBe(true)
    expect(shadesDown(false, 89, 150)).toBe(true)
    expect(shadesDown(false, 90, 150)).toBe(false)
  })

  test('a pointer that stands on the edge does not make them flicker', () => {
    expect(shadesDown(true, 120, 150)).toBe(true)
    expect(shadesDown(false, 120, 150)).toBe(false)
    expect(shadesDown(true, 151, 150)).toBe(false)
  })

  test('a big logo notices the pointer from further away', () => {
    expect(shadesDown(false, 170, 600)).toBe(true)
  })
})
