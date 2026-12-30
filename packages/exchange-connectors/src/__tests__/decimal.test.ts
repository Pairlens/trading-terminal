// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Sums on numbers that are text, the way an order needs them. */
import { describe, expect, it } from 'bun:test'
import {
  compare,
  decimal,
  divide,
  fitPrice,
  isMultiple,
  isPrice,
  minus,
  multiply,
  plus,
  readDecimal,
  toStep,
  writeDecimal,
} from '../core/decimal'

const d = decimal
const w = writeDecimal

describe('numbers as text', () => {
  it('come out as they went in, without zeros at the end', () => {
    for (const [text, out] of [
      ['0.10', '0.1'],
      ['100', '100'],
      ['-0.5', '-0.5'],
      ['0.000', '0'],
      ['-0', '0'],
      ['007.50', '7.5'],
      ['1e-7', '0.0000001'],
      ['1.5E3', '1500'],
      ['123456789012345678901234567890.1', '123456789012345678901234567890.1'],
    ]) {
      expect(w(d(text))).toBe(out)
    }
  })

  it('are nothing when they are not numbers', () => {
    for (const text of [
      '',
      '1,5',
      '.5',
      '5.',
      '0x10',
      'NaN',
      '1e9999',
      '--1',
    ]) {
      expect(readDecimal(text)).toBeNull()
    }
  })

  it('add up exactly', () => {
    expect(w(plus(d('0.1'), d('0.2')))).toBe('0.3')
    expect(w(minus(d('0.3'), d('0.1')))).toBe('0.2')
    expect(w(multiply(d('0.1'), d('0.0123')))).toBe('0.00123')
    expect(w(divide(d('1'), d('3'), 5))).toBe('0.33333')
    expect(w(divide(d('0.5'), d('0.001')))).toBe('500')
    expect(compare(d('1.10'), d('1.1'))).toBe(0)
    expect(compare(d('0.09'), d('0.1'))).toBe(-1)
  })

  it('know their step', () => {
    expect(isMultiple(d('0.3'), d('0.1'))).toBe(true)
    expect(isMultiple(d('0.35'), d('0.1'))).toBe(false)
    expect(isMultiple(d('250'), d('100'))).toBe(false)
    expect(w(toStep(d('0.35'), d('0.1'), 'down'))).toBe('0.3')
    expect(w(toStep(d('0.35'), d('0.1'), 'near'))).toBe('0.4')
    expect(w(toStep(d('0.31'), d('0.1'), 'up'))).toBe('0.4')
    expect(w(toStep(d('0.3'), d('0.1'), 'up'))).toBe('0.3')
  })
})

describe('prices', () => {
  it('fit five figures, and any whole number does', () => {
    const rule = { figures: 5, decimals: 6 }
    for (const [price, fits] of [
      ['1234.5', '1234.5'],
      ['1234.56', '1234.6'],
      ['123456', '123456'],
      ['123456.7', '123457'],
      ['0.00123456', '0.001235'],
      ['0.012345', '0.012345'],
      ['0.0123456', '0.012346'],
    ]) {
      expect(w(fitPrice(d(price), rule, 'near'))).toBe(fits)
      expect(isPrice(d(price), rule)).toBe(price === fits)
    }
  })

  it('fit five figures where whole numbers count as well', () => {
    const rule = { figures: 5, decimals: 8, wholeToo: true as const }
    for (const [price, fits] of [
      ['123456', '123460'],
      ['100550', '100550'],
      ['99999.5', '100000'],
      ['48643', '48643'],
      ['48643.5', '48644'],
      ['1234567', '1234600'],
      ['0.0000030712', '0.00000307'],
    ]) {
      expect(w(fitPrice(d(price), rule, 'near'))).toBe(fits)
      expect(isPrice(d(price), rule)).toBe(price === fits)
    }
  })

  it('fit a step', () => {
    expect(w(fitPrice(d('100.37'), { step: '0.25' }, 'near'))).toBe('100.25')
    expect(isPrice(d('100.50'), { step: '0.25' })).toBe(true)
  })
})
