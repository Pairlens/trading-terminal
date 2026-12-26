// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { INDICATOR_PARAM_SPECS } from '../../indicator-params'
import { fillOf, rangeOf, settle, valueAt } from '../setup-value'

const period = rangeOf(INDICATOR_PARAM_SPECS.period, 20)
const deviation = rangeOf(INDICATOR_PARAM_SPECS.stdDev, 2)

describe('one bar in the settings of an indicator', () => {
  test('spans what is useful, not everything that is allowed', () => {
    expect(period).toMatchObject({ min: 1, max: 500, step: 1, reach: 80 })
    expect(deviation.reach).toBe(8)
  })

  test('dragging past its end goes on until the limit', () => {
    expect(valueAt(1, period)).toBe(80)
    expect(valueAt(2, period)).toBe(159)
    expect(valueAt(40, period)).toBe(500)
    expect(valueAt(-3, period)).toBe(1)
  })

  test('lands on whole steps without the dust of floating point', () => {
    expect(settle(2.1000000000000001 + 0.1, deviation)).toBe(2.2)
    expect(settle(20.4, period)).toBe(20)
  })

  test('is never so empty that there is no edge to take hold of', () => {
    expect(fillOf(1, period)).toBe(2)
    expect(fillOf(80, period)).toBe(100)
    expect(fillOf(400, period)).toBe(100)
  })
})
