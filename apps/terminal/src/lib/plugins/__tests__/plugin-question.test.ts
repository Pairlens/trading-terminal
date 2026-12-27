// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { pluginQuestion } from '../plugin-question'

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263-USDC'
const panel = { market: 'jupiter', pairKey: BONK }

describe('what a plugin asks about', () => {
  test('the market it names, whatever its panel shows', () => {
    const order = { action: 'place', market: 'okx', pair: 'BTC-USDT' }
    expect(pluginQuestion(order, panel)).toEqual({
      market: 'okx',
      pair: 'BTC-USDT',
      timeframe: undefined,
      assetClass: undefined,
    })
    // The pair of the panel is not of this market, so it stays out.
    expect(pluginQuestion({ market: 'okx' }, panel)).toEqual({ market: 'okx' })
  })

  test('its panel, when it names none', () => {
    expect(pluginQuestion({ action: 'fetch' }, panel)).toEqual({
      market: 'jupiter',
      pair: BONK,
    })
    expect(pluginQuestion({ pair: BONK }, panel)).toMatchObject({
      market: 'jupiter',
      assetClass: 'dex',
    })
  })

  test('nothing in particular, without either', () => {
    expect(pluginQuestion({ limit: 5 }, null)).toEqual({ market: null })
    expect(pluginQuestion({ market: '' }, null)).toEqual({ market: null })
  })
})
