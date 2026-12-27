// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import {
  NOW_REACH,
  RUNG_HEIGHT,
  ladderHeight,
  placeRungs,
} from '../alert-ladder'

const rung = (price: number) => ({ id: String(price), price })

describe('placeRungs', () => {
  it('hangs what is above the price above it, nearest first', () => {
    const placed = placeRungs([rung(110), rung(105), rung(90)], 100, 400)
    expect(placed.get('110')!).toBeLessThan(placed.get('105')!)
    expect(placed.get('105')!).toBeLessThanOrEqual(200 - NOW_REACH)
    expect(placed.get('90')!).toBeGreaterThanOrEqual(200 + NOW_REACH)
  })

  it('never lets two rows overlap, however close their prices', () => {
    const rungs = [100.1, 100.2, 100.3, 99.9, 99.8, 112].map(rung)
    const placed = [...placeRungs(rungs, 100, 400).values()].sort(
      (a, b) => a - b,
    )
    for (let i = 1; i < placed.length; i++) {
      expect(placed[i] - placed[i - 1]).toBeGreaterThanOrEqual(RUNG_HEIGHT)
    }
  })

  it('fits inside the height it asks for', () => {
    const rungs = [101, 102, 103, 104, 105, 99].map(rung)
    const height = ladderHeight(rungs, 100)
    for (const y of placeRungs(rungs, 100, height).values()) {
      expect(y).toBeGreaterThanOrEqual(RUNG_HEIGHT / 2)
      expect(y).toBeLessThanOrEqual(height - RUNG_HEIGHT / 2)
    }
  })
})
