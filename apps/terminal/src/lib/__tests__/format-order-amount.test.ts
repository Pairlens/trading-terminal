// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { formatOrderAmount } from '../format-price'
import { formatSpreadPercent } from '@/components/terminal/orderbook-pane'

describe('formatOrderAmount', () => {
  test('says a size the way it is written, never abbreviated', () => {
    expect(formatOrderAmount(56, 'en')).toBe('56')
    expect(formatOrderAmount(0.2, 'en')).toBe('0.2')
    expect(formatOrderAmount(1234.5, 'en')).toBe('1,234.5')
    expect(formatOrderAmount(2_500_000, 'en')).toBe('2,500,000')
  })

  test('keeps a very small size readable instead of rounding it to nothing', () => {
    expect(formatOrderAmount(0.00001015, 'en')).toBe('0.00001015')
  })

  test("follows the reader's language", () => {
    expect(formatOrderAmount(1234.5, 'de')).toBe('1.234,5')
  })
})

describe('formatSpreadPercent', () => {
  test('two figures at any depth', () => {
    expect(formatSpreadPercent(0.41234, 'en')).toBe('0.41%')
    expect(formatSpreadPercent(0.0002035, 'en')).toBe('0.0002%')
    expect(formatSpreadPercent(0.0002035, 'de')).toBe('0,0002%')
  })
})
