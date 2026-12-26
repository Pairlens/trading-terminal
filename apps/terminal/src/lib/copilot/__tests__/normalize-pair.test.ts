// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'

import { normalizePair } from '../tool-deps'

test('a pair is keyed the way the terminal keys it', () => {
  expect(normalizePair(' btc/usdt ')).toBe('BTC-USDT')
  expect(normalizePair('eth_usd')).toBe('ETH-USD')
  expect(normalizePair('aapl')).toBe('AAPL')
})

test('the address of a token keeps its capitals', () => {
  const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
  expect(normalizePair(`${mint}-usdc`)).toBe(`${mint}-USDC`)
})
