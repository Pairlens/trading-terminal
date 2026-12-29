// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { axisText } from '../axis-text'

const price = (value: number) => `price ${value}`
const text = (options: Partial<Parameters<typeof axisText>[0]>) =>
  axisText({
    comparing: false,
    compareMode: 'indexed',
    priceScaleMode: 'normal',
    price,
    ...options,
  })

describe('axisText', () => {
  test('a chart alone reads in prices', () => {
    expect(text({})(49_000)).toBe('price 49000')
    expect(text({ priceScaleMode: 'logarithmic' })(49_000)).toBe('price 49000')
  })

  test('compared lines read as how far they moved, from nothing', () => {
    const say = text({ comparing: true })
    expect(say(101.25)).toBe('+1.25%')
    expect(say(97)).toBe('-3.00%')
    expect(say(100)).toBe('0.00%')
  })

  test('that wins over the scale the chart itself is set to', () => {
    expect(
      text({ comparing: true, priceScaleMode: 'percentage' })(101.25),
    ).toBe('+1.25%')
    expect(
      text({
        comparing: true,
        compareMode: 'price',
        priceScaleMode: 'indexedTo100',
      })(12),
    ).toBe('price 12')
  })

  test('on scales of their own the axis belongs to the first line', () => {
    const own = { comparing: true, compareMode: 'dual-axis' } as const
    expect(text(own)(49_000)).toBe('price 49000')
    expect(text({ ...own, priceScaleMode: 'percentage' })(2.5)).toBe('+2.50%')
  })

  test('percent and index scales of a chart alone', () => {
    expect(text({ priceScaleMode: 'percentage' })(-0.4)).toBe('-0.40%')
    expect(text({ priceScaleMode: 'indexedTo100' })(101.204)).toBe('101.20')
  })
})
