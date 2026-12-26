// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { placeUnder } from '../moving-tiles'

/** Two next to each other with a gap of ten, and one that is hidden. */
const PLACES = [
  { x: 0, y: 0, width: 200, height: 300 },
  { x: 210, y: 0, width: 400, height: 300 },
  { x: 0, y: 0, width: 0, height: 0 },
]
const held = { from: 0, over: 1 }

describe('where a tile lands', () => {
  test('in the place under the pointer', () => {
    expect(placeUnder(PLACES, { x: 20, y: 20 }, held)).toBe(0)
    expect(placeUnder(PLACES, { x: 400, y: 290 }, held)).toBe(1)
  })

  test('in the last place while the pointer crosses a gap', () => {
    const between = { x: 205, y: 100 }
    expect(placeUnder(PLACES, between, { from: 0, over: 1 })).toBe(1)
    expect(placeUnder(PLACES, between, { from: 1, over: 0 })).toBe(0)
  })

  test('in the last place just outside the board', () => {
    expect(placeUnder(PLACES, { x: 400, y: 330 }, held)).toBe(1)
  })

  test('back home when it is let go far away', () => {
    expect(placeUnder(PLACES, { x: 400, y: 900 }, held)).toBe(0)
    expect(placeUnder(PLACES, { x: -500, y: 20 }, held)).toBe(0)
  })

  test('never in a place that is hidden', () => {
    expect(placeUnder([PLACES[2], PLACES[1]], { x: 0, y: 0 }, held)).toBe(0)
    expect(
      placeUnder([PLACES[1], PLACES[2]], { x: 0, y: 0 }, { from: 0, over: 0 }),
    ).toBe(0)
  })
})
