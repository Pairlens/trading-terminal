// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { checkIn, exitIn, limitIn, priceStep } from '../step-modes'

describe('a level keeps its place when it is said another way', () => {
  test('an exit of a buy', () => {
    const win = { entry: 47_407, side: 'buy', wins: true } as const
    expect(exitIn('absolute', 5, win)).toBe(49_777)
    expect(exitIn('percent', 49_777, win)).toBe(5)
    expect(exitIn('absolute', 3, { ...win, wins: false })).toBe(45_985)
  })

  test('an exit of a sell lies the other way', () => {
    const win = { entry: 100, side: 'sell', wins: true } as const
    expect(exitIn('absolute', 5, win)).toBe(95)
    expect(exitIn('percent', 95, win)).toBe(5)
    expect(exitIn('absolute', 5, { ...win, wins: false })).toBe(105)
  })

  test('a limit order', () => {
    expect(limitIn('absolute', 'offset-percent', -2, 200)).toBe(196)
    expect(limitIn('offset-absolute', 'absolute', 196, 200)).toBe(-4)
    expect(limitIn('offset-percent', 'offset-absolute', -4, 200)).toBe(-2)
  })

  test('a check never becomes zero percent', () => {
    expect(checkIn('price-below', 'percent-change', -1, 200)).toBe(198)
    expect(checkIn('percent-change', 'price-above', 200, 200)).toBe(0.5)
  })

  test('without a price the number stays', () => {
    const none = { entry: 0, side: 'buy', wins: true } as const
    expect(exitIn('absolute', 5, none)).toBe(5)
    expect(limitIn('absolute', 'offset-percent', -2, 0)).toBe(-2)
  })
})

test('a price moves by a hundredth of its own size', () => {
  expect(priceStep(47_407)).toBe(100)
  expect(priceStep(182.4)).toBe(1)
  expect(priceStep(0.0123)).toBe(0.0001)
})
