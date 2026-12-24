// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  LIMIT_GRAB_HALF,
  WHOLE_PLOT,
  clampLimitDragY,
  limitRange,
  placeLimitLine,
  stripShift,
} from '../chart/limit-line-geometry'

/** The price-mapped part of the chart on a tall phone. */
const PLOT = 440
/** 150px of it in view, from 120 down. */
const STRIP = { top: 120, bottom: 270 }

describe('limitRange', () => {
  test('stops half a grab area short of both edges', () => {
    expect(limitRange(PLOT, STRIP)).toEqual({
      from: 120 + LIMIT_GRAB_HALF,
      to: 270 - LIMIT_GRAB_HALF,
    })
  })

  test('nothing covering the chart means the whole plot', () => {
    expect(limitRange(PLOT, WHOLE_PLOT)).toEqual({ from: 0, to: PLOT })
  })

  test('never reaches past the plot, however tall the strip', () => {
    expect(limitRange(120, { top: 0, bottom: 400 })).toEqual({
      from: 0,
      to: 120,
    })
  })

  test('a strip with no room for a grab area is one single place', () => {
    const { from, to } = limitRange(PLOT, { top: 100, bottom: 120 })
    expect(to).toBe(from)
  })
})

describe('placeLimitLine', () => {
  test('a price in the strip is drawn where it is', () => {
    expect(placeLimitLine(200, PLOT, STRIP)).toEqual({
      y: 200,
      pinned: null,
      visible: true,
    })
  })

  test('a price behind the sheet waits at the bottom and says so', () => {
    expect(placeLimitLine(430, PLOT, STRIP)).toEqual({
      y: 248,
      pinned: 'below',
      visible: true,
    })
  })

  test('a price behind the headline waits at the top and says so', () => {
    expect(placeLimitLine(10, PLOT, STRIP)).toEqual({
      y: 142,
      pinned: 'above',
      visible: true,
    })
  })

  test('a price off the plot hides instead of being pinned', () => {
    for (const y of [-4, PLOT + 1, null, Number.NaN]) {
      expect(placeLimitLine(y, PLOT, STRIP).visible).toBe(false)
    }
  })

  test('landing exactly on an edge does not read as pinned', () => {
    // A drag that ends on the edge writes back a rounded price, which maps a
    // fraction of a pixel further out.
    expect(placeLimitLine(248.4, PLOT, STRIP).pinned).toBeNull()
    expect(placeLimitLine(141.6, PLOT, STRIP).pinned).toBeNull()
    expect(placeLimitLine(250, PLOT, STRIP).pinned).toBe('below')
  })
})

describe('clampLimitDragY', () => {
  test('a drag cannot leave the strip in either direction', () => {
    expect(clampLimitDragY(-40, PLOT, STRIP)).toBe(142)
    expect(clampLimitDragY(200, PLOT, STRIP)).toBe(200)
    // Pointer capture keeps delivering moves over the sheet.
    expect(clampLimitDragY(600, PLOT, STRIP)).toBe(248)
  })

  test('it ends where the placement pins to', () => {
    expect(clampLimitDragY(9999, PLOT, STRIP)).toBe(
      placeLimitLine(PLOT, PLOT, STRIP).y,
    )
    expect(clampLimitDragY(-9999, PLOT, STRIP)).toBe(
      placeLimitLine(0, PLOT, STRIP).y,
    )
  })
})

describe('stripShift', () => {
  // The plot starts at 250 and the strip is 122 to 272.
  test('puts the price in the middle of the strip', () => {
    const shift = stripShift(200, 250, PLOT, 122, 272)
    expect(250 + shift + 200).toBe(197)
  })

  test('never shows the end of the chart inside the strip', () => {
    // A price at the very top: the chart stops at the strip's top edge.
    expect(250 + stripShift(0, 250, PLOT, 122, 272)).toBe(122)
    // And at the very bottom: its last pixel stops at the strip's bottom.
    expect(250 + PLOT + stripShift(PLOT, 250, PLOT, 122, 272)).toBe(272)
  })

  test('a price that is not known yet means the middle of the plot', () => {
    expect(stripShift(null, 250, PLOT, 122, 272)).toBe(
      stripShift(PLOT / 2, 250, PLOT, 122, 272),
    )
  })
})
