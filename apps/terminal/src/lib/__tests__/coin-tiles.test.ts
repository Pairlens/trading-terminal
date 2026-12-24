// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { coinTileFit } from '../coin-tiles'

describe('coinTileFit', () => {
  test('nothing is pushed out of the bottom of a tile, whatever its shape', () => {
    for (let width = 43; width <= 900; width += 17) {
      for (let height = 35; height <= 700; height += 13) {
        for (const symbol of ['XRP', 'USDT', 'FARTCOIN']) {
          const fit = coinTileFit(symbol, width, height)
          // A tile too low for two lines has no logo to make room for.
          if (fit.logo === 0) continue
          const used =
            fit.padding * 2 + fit.logo + fit.symbol * 1.2 + fit.move + 4
          expect(used).toBeLessThanOrEqual(height + 0.001)
        }
      }
    }
  })

  test('a tile too small for a word keeps the logo alone', () => {
    const fit = coinTileFit('BTC', 30, 30)
    expect(fit.symbol).toBe(0)
    expect(fit.logo).toBeGreaterThan(0)
  })

  test('a big tile has room for all three', () => {
    const fit = coinTileFit('BTC', 400, 300)
    expect(fit.logo).toBeGreaterThan(0)
    expect(fit.symbol).toBeGreaterThan(40)
    expect(fit.move).toBeGreaterThan(20)
  })
})
