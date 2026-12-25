// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { pictureSpot, wordsSpot } from '../grow'

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
})

describe('where the parts of an open clip come from', () => {
  const big = rect(60, 200, 1600, 1000)

  test('a picture as wide as its frame', () => {
    const spot = pictureSpot(big, rect(100, 50, 800, 400))
    expect(spot).toEqual({ x: 40, y: -150, scale: 0.5, cut: 0 })
  })

  test('a picture that is cut off on the right', () => {
    // 500 high needs 800 of width, and the frame has 300.
    const spot = pictureSpot(big, rect(60, 200, 300, 500))
    expect(spot).toEqual({ x: 0, y: 0, scale: 0.5, cut: 0 })
  })

  test('a picture that is cut off on the left', () => {
    // The 500 that do not fit are on the other side of it: 1000 at full size.
    const spot = pictureSpot(big, rect(60, 200, 300, 500), 1)
    expect(spot).toEqual({ x: -500, y: 0, scale: 0.5, cut: 1000 })
  })

  test('words, with the middle of their first lines on each other', () => {
    const { x, y, scale } = wordsSpot(
      { left: 60, top: 40, height: 60, font: 64 },
      { left: 20, top: 10, height: 40, font: 32 },
    )
    expect(scale).toBe(0.5)
    expect(x).toBe(-40)
    // The middle of the small line is at 30, and so is that of the big one.
    expect(40 + y + (scale * 60) / 2).toBe(30)
  })
})
