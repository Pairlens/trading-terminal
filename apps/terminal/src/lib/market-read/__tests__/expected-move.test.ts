// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { chooseExpiries, firstExpiry, leaning, rangeAt } from '../expected-move'
import type { OptionsExpiry } from '@pairlens/shared/instrument-types'

const DAY = 86_400_000
const at = (days: number, openInterest = 1): OptionsExpiry => ({
  expiry: days * DAY,
  underlying: 100,
  impliedVol: 50,
  expectedMovePct: 5,
  putCallRatio: 1,
  maxPain: 100,
  openInterest,
})
const days = (chosen: Array<OptionsExpiry>) =>
  chosen.map((one) => one.expiry / DAY)

describe('chooseExpiries', () => {
  it('goes from tomorrow to next quarter in five steps', () => {
    const all = [
      at(0.3, 900),
      at(1, 50),
      at(2, 40),
      at(3, 30),
      at(5, 800),
      at(12, 200),
      at(19, 100),
      at(33, 900),
      at(61, 90),
      at(89, 700),
      at(180, 300),
    ]
    expect(days(chooseExpiries(all, 0))).toEqual([1, 2, 5, 12, 33])
  })

  it('makes do with what is listed', () => {
    expect(chooseExpiries([], 0)).toEqual([])
    expect(days(chooseExpiries([at(2), at(60)], 0))).toEqual([2, 60])
  })
})

describe('firstExpiry', () => {
  it('starts at least three days out, when there is such a day', () => {
    expect(firstExpiry([at(1), at(5), at(12)], 0)?.expiry).toBe(5 * DAY)
    expect(firstExpiry([at(1)], 0)?.expiry).toBe(DAY)
    expect(firstExpiry([], 0)).toBeUndefined()
  })
})

describe('what the numbers say', () => {
  it('reads puts for every call', () => {
    expect(leaning(1.4)).toBe('cover')
    expect(leaning(0.6)).toBe('rise')
    expect(leaning(1)).toBe('even')
  })

  it('opens the range with the square root of time', () => {
    expect(rangeAt(100, 10, 0)).toEqual({ low: 100, high: 100 })
    expect(rangeAt(100, 10, 0.25).high).toBeCloseTo(105, 10)
    expect(rangeAt(100, 10, 1).low).toBeCloseTo(90, 10)
  })
})
