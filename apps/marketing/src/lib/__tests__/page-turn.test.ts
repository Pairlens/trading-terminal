// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { shapes } from '../../scripts/page-turn'

const screen = { width: 1440, height: 860 }
const link = { left: 455, top: 14, right: 531, bottom: 58 }

/** The numbers of `inset(top right bottom left round …)`. */
function read(shape: string) {
  const [edges, corners] = shape
    .slice('inset('.length, -1)
    .split(' round ')
    .map((part) => part.split(' ').map(parseFloat))
  return { edges, corners }
}

describe('a page opens out of its link', () => {
  const all = shapes(link, screen).map(read)

  test('it starts as the link', () => {
    expect(all[0].edges).toEqual([14, 1440 - 531, 860 - 58, 455])
  })

  test('it ends with its round corners off the screen', () => {
    const { edges, corners } = all.at(-1)!
    const round = Math.max(...corners)
    // A circle leaves a corner of the box empty as far as this.
    const empty = round * (1 - Math.SQRT1_2)
    for (const edge of edges) expect(-edge).toBeGreaterThanOrEqual(empty)
  })

  test('it only ever grows', () => {
    for (let at = 1; at < all.length; at++)
      all[at].edges.forEach((edge, side) =>
        expect(edge).toBeLessThanOrEqual(all[at - 1].edges[side]),
      )
  })

  test('the corner next to the link stays small', () => {
    const tail = (spot: typeof link) => {
      const { corners } = read(shapes(spot, screen)[8])
      return corners.indexOf(Math.min(...corners))
    }
    // Top left, top right, bottom right, bottom left.
    expect(tail(link)).toBe(0)
    expect(tail({ ...link, left: 1200, right: 1300 })).toBe(1)
    expect(tail({ ...link, top: 780, bottom: 800 })).toBe(3)
  })
})
