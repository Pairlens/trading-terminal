// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'
import { axisExamples } from '../axis-examples'

const bitcoin = { last: 60_000, first: 50_000, prediction: false }

test('says what the axis would say at the last price', () => {
  expect(axisExamples({ ...bitcoin, cap: null })).toEqual({
    price: '60,000.00',
    percent: '+20.00%',
    index: '120.00',
  })
})

test('a market cap only where the supply is known', () => {
  const cap = { supply: 20_000_000, sign: '$' }
  expect(axisExamples({ ...bitcoin, cap }).marketCap).toBe('$1.2000T')
})

test('an answer on a prediction market is in cents', () => {
  const { price } = axisExamples({
    last: 0.42,
    first: 0.4,
    prediction: true,
    cap: null,
  })
  expect(price).toContain('42')
  expect(price).toContain('¢')
})

test('nothing is made up before the candles are there', () => {
  expect(
    axisExamples({
      last: undefined,
      first: undefined,
      prediction: false,
      cap: null,
    }),
  ).toEqual({})
  expect(axisExamples({ ...bitcoin, first: 0, cap: null })).toEqual({
    price: '60,000.00',
  })
})
