// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { chartText, formatMarketCap } from '../chart-text'

describe('formatMarketCap', () => {
  test('five figures and a letter, whatever the size', () => {
    expect(formatMarketCap(1_761_234_567_890, '$')).toBe('$1.7612T')
    expect(formatMarketCap(98_452_000_000, '$')).toBe('$98.452B')
    expect(formatMarketCap(981_440_000, '€')).toBe('€981.44M')
    expect(formatMarketCap(45_312, '$')).toBe('$45.312K')
    expect(formatMarketCap(812.4, '$')).toBe('$812.40')
    expect(formatMarketCap(0, '$')).toBe('$0.00')
  })

  test('what rounds up to the next letter takes it', () => {
    expect(formatMarketCap(999_999, '$')).toBe('$1.0000M')
    expect(formatMarketCap(999.9999, '$')).toBe('$1.0000K')
  })

  test('below nothing, which an axis can reach', () => {
    expect(formatMarketCap(-45_312, '$')).toBe('-$45.312K')
    expect(formatMarketCap(-1e-9, '$')).toBe('$0.00')
    expect(formatMarketCap(Number.NaN, '$')).toBe('--')
  })
})

describe('chartText', () => {
  test('in price it says what the axis always said', () => {
    const text = chartText({ prediction: false, cap: null })
    expect(text.value(0.0000123)).toBe('0.00001230')
    expect(text.named(91_000)).toBe('91,000.00')
    expect(text.move(5, 91_000)).toBe('+5.00')
    expect(chartText({ prediction: true, cap: null }).value(0.34)).toBe('34¢')
  })

  test('in market cap the price stands behind a value that is alone', () => {
    const text = chartText({
      prediction: false,
      cap: { supply: 1e9, sign: '$' },
    })
    expect(text.value(0.0000123)).toBe('$12.300K')
    expect(text.named(0.0000123)).toBe('$12.300K (0.00001230)')
    expect(text.move(0.000001, 0.0000123)).toBe('+$1.0000K')
    expect(text.move(-0.000001, 0.0000123)).toBe('-$1.0000K')
    expect(text.move(0, 0.0000123)).toBe('$0.00')
  })
})
