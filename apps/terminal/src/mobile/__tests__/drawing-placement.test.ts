// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where the cross stands that a finger moves. It may never be where the chart
 * has no place for a point, or the price in the sheet is not the one it sets.
 */
import { describe, expect, test } from 'bun:test'

import {
  RETICLE_FINGER_OFFSET_Y,
  centreOfPlot,
  clampToPlot,
  reticleForTouch,
} from '../chart/drawing-placement'

/** The chart band on an iPhone 16 Pro with the drawing toolbar docked. */
const FRAME = {
  width: 402,
  height: 620,
  priceAxisWidth: 56,
  timeAxisHeight: 22,
}

describe('reticle geometry', () => {
  test('it parks in the middle of the plot, not the middle of the band', () => {
    // The price gutter and the time axis are not plot: a reticle centred on
    // the element would sit right of centre and low.
    expect(centreOfPlot(FRAME)).toEqual({ x: 173, y: 299 })
  })

  test('the reticle floats above the fingertip', () => {
    const touch = { x: 200, y: 400 }
    expect(reticleForTouch(touch, FRAME)).toEqual({
      x: 200,
      y: 400 - RETICLE_FINGER_OFFSET_Y,
    })
  })

  test('a touch near the top pins the reticle to the top of the plot', () => {
    expect(reticleForTouch({ x: 10, y: 12 }, FRAME).y).toBe(0)
  })

  test('the reticle never enters the price gutter or the time axis', () => {
    const corner = clampToPlot({ x: 10_000, y: 10_000 }, FRAME)
    expect(corner.x).toBe(FRAME.width - FRAME.priceAxisWidth - 1)
    expect(corner.y).toBe(FRAME.height - FRAME.timeAxisHeight - 1)
    expect(clampToPlot({ x: -40, y: -40 }, FRAME)).toEqual({ x: 0, y: 0 })
  })

  test('a degenerate frame clamps to the origin rather than going negative', () => {
    const tiny = {
      width: 20,
      height: 10,
      priceAxisWidth: 56,
      timeAxisHeight: 22,
    }
    expect(clampToPlot({ x: 5, y: 5 }, tiny)).toEqual({ x: 0, y: 0 })
    expect(centreOfPlot(tiny)).toEqual({ x: 0, y: 0 })
  })
})
