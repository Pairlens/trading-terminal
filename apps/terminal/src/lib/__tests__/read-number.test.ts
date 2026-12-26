// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { readAmount, readNumber } from '../read-number'

describe('readNumber', () => {
  test.each([
    ['46,000', 'en', 46000],
    ['46.000', 'es', 46000],
    ['46.000', 'en', 46],
    ['1,234', 'es', 1.234],
    ['1.234.567', 'de', 1234567],
    ['1,234,567.5', 'en', 1234567.5],
    ['1.234.567,5', 'en', 1234567.5],
    ['46 000,5', 'fr', 46000.5],
    ["46'000", 'de-CH', 46000],
    ['0,125', 'en', 0.125],
    ['0.125', 'es', 0.125],
    ['1,5', 'en', 1.5],
    ['-3%', 'en', -3],
    ['±3%', 'en', 3],
    ['$1,200.50', 'en', 1200.5],
    ['.5', 'en', 0.5],
    ['5.', 'en', 5],
  ])('%s in %s', (typed, locale, value) => {
    expect(readNumber(typed, locale)).toBe(value)
  })

  test('what is written is read back, in every way of writing it', () => {
    for (const locale of ['en', 'es', 'de', 'fr', 'it', 'pt', 'pl', 'tr', 'ja'])
      for (const value of [46000, 1234.5, 12345.678, 0.000012, 987, 1000000])
        expect(
          readNumber(
            value.toLocaleString(locale, { maximumFractionDigits: 8 }),
            locale,
          ),
        ).toBe(value)
  })

  test('nothing to read', () => {
    for (const typed of ['', 'abc', '%', '.', '-'])
      expect(readNumber(typed)).toBeNull()
  })
})

test('an amount takes thousands and millions', () => {
  expect(readAmount('46.5k', 'en')).toBe(46500)
  expect(readAmount('2m', 'en')).toBe(2_000_000)
  expect(readAmount('0', 'en')).toBeNull()
  expect(readAmount('-5', 'en')).toBeNull()
})
