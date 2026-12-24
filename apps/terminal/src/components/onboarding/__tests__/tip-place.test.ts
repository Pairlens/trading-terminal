// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { placeTip } from '../tip-place'

const TIP = { w: 416, h: 340 }
const SCREEN = { w: 1440, h: 900 }

describe('placeTip', () => {
  test('sits beside a column, with its sharp corner on it', () => {
    const left = placeTip({ x: 60, y: 50, w: 320, h: 800 }, TIP, SCREEN)
    expect(left).toEqual({ x: 394, y: 50, corner: 'tl' })
    const right = placeTip({ x: 1100, y: 50, w: 320, h: 800 }, TIP, SCREEN)
    expect(right).toEqual({ x: 670, y: 50, corner: 'tr' })
  })

  test('sits level with a rail icon at the bottom, and stays on screen', () => {
    const at = placeTip({ x: 8, y: 820, w: 36, h: 36 }, TIP, SCREEN)
    expect(at.y + TIP.h).toBeLessThanOrEqual(SCREEN.h)
    expect(at.corner).toBe('bl')
  })

  test('goes above a wide strip, and below one at the top', () => {
    const strip = { x: 60, y: 700, w: 1360, h: 40 }
    expect(placeTip(strip, TIP, SCREEN)).toMatchObject({ y: 346, corner: 'bl' })
    const top = { ...strip, y: 10 }
    expect(placeTip(top, TIP, SCREEN)).toMatchObject({ y: 64, corner: 'tl' })
  })

  test('goes on top of what fills the screen, in the corner asked for', () => {
    const all = { x: 60, y: 50, w: 1360, h: 840 }
    expect(placeTip(all, TIP, SCREEN)).toMatchObject({ corner: 'br' })
    const at = placeTip(all, TIP, SCREEN, 'tl')
    expect(at).toEqual({ x: 76, y: 66, corner: 'tl' })
  })

  test('is in the middle when there is nothing to point at', () => {
    expect(placeTip(null, TIP, SCREEN)).toEqual({
      x: 512,
      y: 280,
      corner: null,
    })
  })

  test('never leaves a screen smaller than itself', () => {
    const at = placeTip({ x: 0, y: 0, w: 300, h: 300 }, TIP, { w: 320, h: 300 })
    expect(at.x).toBe(12)
    expect(at.y).toBe(12)
  })
})
