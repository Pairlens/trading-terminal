// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import {
  applyScaleMode,
  axisReading,
  isLogAxis,
  showOnAxis,
  spaceAxis,
} from '../price-axis'
import type { AxisChoice, AxisReading, AxisSituation } from '../price-axis'

const plain: AxisChoice = {
  scaleMode: 'normal',
  value: 'price',
  compareMode: 'indexed',
  logPrices: false,
}
const alone: AxisSituation = {
  comparing: false,
  hasCap: true,
  moneyCompare: 'dual-axis',
}
const beside: AxisSituation = { ...alone, comparing: true }
const says = (choice: AxisChoice, where = alone) =>
  `${axisReading(choice, where)}${isLogAxis(choice, where) ? ' log' : ''}`

describe('what the axis says', () => {
  test('is what the library draws, not what was picked last', () => {
    expect(says(plain)).toBe('price')
    // The case somebody asked about: percentages under a lit "Price".
    expect(says({ ...plain, scaleMode: 'percentage' })).toBe('percent')
    expect(says({ ...plain, scaleMode: 'indexedTo100' })).toBe('index')
    expect(says({ ...plain, scaleMode: 'logarithmic' })).toBe('price log')
  })

  test('is a market cap only where somebody knows the supply', () => {
    const cap: AxisChoice = { ...plain, value: 'marketCap' }
    expect(says(cap)).toBe('marketCap')
    expect(says(cap, { ...alone, hasCap: false })).toBe('price')
    expect(says({ ...cap, scaleMode: 'percentage' })).toBe('percent')
  })

  test('is the axis compared lines share', () => {
    const log: AxisChoice = { ...plain, scaleMode: 'logarithmic' }
    expect(says(log, beside)).toBe('percent')
    expect(says({ ...log, compareMode: 'price' }, beside)).toBe('price log')
    expect(says({ ...log, compareMode: 'dual-axis' }, beside)).toBe('price log')
  })
})

describe('asking for something else', () => {
  test('always gets it', () => {
    const readings: Array<AxisReading> = [
      'price',
      'marketCap',
      'percent',
      'index',
    ]
    for (const from of readings) {
      for (const to of readings) {
        const there = showOnAxis(plain, from, alone)
        expect(axisReading(showOnAxis(there, to, alone), alone)).toBe(to)
      }
    }
  })

  test('finds the logarithm again after percentages', () => {
    const log = spaceAxis(plain, true, alone)
    expect(says(log)).toBe('price log')
    const percent = showOnAxis(log, 'percent', alone)
    expect(says(percent)).toBe('percent')
    const index = showOnAxis(percent, 'index', alone)
    expect(says(showOnAxis(index, 'price', alone))).toBe('price log')
    expect(says(showOnAxis(index, 'marketCap', alone))).toBe('marketCap log')
  })

  test('does not bring a logarithm that was switched off', () => {
    const off = spaceAxis(spaceAxis(plain, true, alone), false, alone)
    const percent = showOnAxis(off, 'percent', alone)
    expect(says(showOnAxis(percent, 'price', alone))).toBe('price')
  })

  test('a scale saved before there was a memory goes back to plain prices', () => {
    const saved: AxisChoice = { ...plain, scaleMode: 'percentage' }
    expect(says(showOnAxis(saved, 'price', alone))).toBe('price')
  })
})

describe('Log', () => {
  test('is about money, so it brings it back', () => {
    const percent = showOnAxis(plain, 'percent', alone)
    expect(says(spaceAxis(percent, true, alone))).toBe('price log')
  })

  test('works on a market cap too', () => {
    const cap = showOnAxis(plain, 'marketCap', alone)
    expect(says(spaceAxis(cap, true, alone))).toBe('marketCap log')
  })
})

describe('while lines are compared', () => {
  test('Price and Log leave the percentages, the way it was last', () => {
    const price = showOnAxis(plain, 'price', beside)
    expect(price.compareMode).toBe('dual-axis')
    expect(says(price, beside)).toBe('price')
    const together: AxisSituation = { ...beside, moneyCompare: 'price' }
    expect(spaceAxis(plain, true, together)).toMatchObject({
      compareMode: 'price',
      scaleMode: 'logarithmic',
    })
  })

  test('a market cap has an axis of its own', () => {
    const together: AxisSituation = { ...beside, moneyCompare: 'price' }
    const cap = showOnAxis(plain, 'marketCap', together)
    expect(says(cap, together)).toBe('marketCap')
  })

  test('percent is about the lines and leaves the chart as it was', () => {
    const log = spaceAxis(plain, true, beside)
    const percent = showOnAxis(log, 'percent', beside)
    expect(says(percent, beside)).toBe('percent')
    // The other lines are taken off again.
    expect(says(percent, alone)).toBe('price log')
  })
})

test('the one word of the library and the assistant goes the same way', () => {
  const log = applyScaleMode(plain, 'logarithmic', alone)
  expect(says(log)).toBe('price log')
  const percent = applyScaleMode(log, 'percentage', alone)
  expect(says(percent)).toBe('percent')
  expect(says(applyScaleMode(percent, 'indexedTo100', alone))).toBe('index')
  // "normal" is asked for by name, so it wins over what was remembered.
  expect(says(applyScaleMode(percent, 'normal', alone))).toBe('price')
  expect(says(applyScaleMode(plain, 'normal', beside), beside)).toBe('price')
})
