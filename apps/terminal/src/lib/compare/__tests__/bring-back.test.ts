// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { bringBack } from '@/lib/compare/bring-back'
import { nextCompareHue } from '@/lib/drawing-look'

const first = nextCompareHue([])
const second = nextCompareHue([first])
const line = (pairKey: string, color: string, market = 'okx') => ({
  pairKey,
  market,
  color,
})

describe('taking back a clear', () => {
  const cleared = [line('ETH-USDT', first), line('SOL-USDT', second)]

  test('every pair is back, in its order and its colour', () => {
    expect(bringBack(cleared, [])).toEqual(cleared)
  })

  test('one that was added since stays, and no two share a colour', () => {
    const lines = bringBack(cleared, [line('XRP-USDT', first)])
    expect(lines.map(({ pairKey }) => pairKey)).toEqual([
      'ETH-USDT',
      'SOL-USDT',
      'XRP-USDT',
    ])
    expect(new Set(lines.map(({ color }) => color)).size).toBe(3)
  })

  test('one that was added again is there once', () => {
    expect(bringBack(cleared, [line('SOL-USDT', first)])).toEqual(cleared)
  })

  test('the same pair of another exchange is another line', () => {
    const lines = bringBack(cleared, [line('ETH-USDT', first, 'kraken')])
    expect(lines).toHaveLength(3)
  })
})
