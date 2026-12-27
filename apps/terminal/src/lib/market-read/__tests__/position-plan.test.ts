// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import {
  planPosition,
  startingLevels,
  tidyPrice,
  withAmount,
} from '../position-plan'

const base = {
  capital: 24_180,
  riskPct: 1,
  entry: 49_500,
  stop: 48_500,
  target: 51_500,
  limitPct: 0,
}

describe('planPosition', () => {
  it('loses exactly what was risked when the stop is reached', () => {
    const plan = planPosition(base)
    expect(plan?.lose).toBeCloseTo(241.8, 10)
    expect(plan!.units * (base.entry - base.stop)).toBeCloseTo(241.8, 10)
    expect(plan?.win).toBeCloseTo(483.6, 10)
    expect(plan?.ratio).toBeCloseTo(2, 10)
    expect(plan?.side).toBe('buy')
  })

  it('reads a stop above the entry as selling', () => {
    expect(planPosition({ ...base, stop: 50_500, target: 47_500 })?.side).toBe(
      'sell',
    )
  })

  it('is no plan when both exits are on one side, or there is no distance', () => {
    expect(planPosition({ ...base, target: 48_000 })).toBeNull()
    expect(planPosition({ ...base, stop: base.entry })).toBeNull()
    expect(planPosition({ ...base, capital: 0 })).toBeNull()
  })

  it("says what the user's own limit leaves", () => {
    const plan = planPosition({ ...base, limitPct: 30 })
    expect(plan!.share).toBeGreaterThan(30)
    // A hair under, like the ticket's own button, so that the next tick does
    // not put it back over.
    expect(plan!.most).toBe(7_246)
    expect(planPosition({ ...base, limitPct: 90 })?.most).toBeNull()
  })

  it('loses less when it buys less', () => {
    const plan = planPosition({ ...base, limitPct: 30 })!
    const lower = withAmount(plan, plan.most!)
    expect(lower.share).toBeLessThan(30)
    expect(lower.share).toBeGreaterThan(29.9)
    expect(lower.lose).toBeLessThan(plan.lose)
    expect(lower.lose / lower.amount).toBeCloseTo(plan.lose / plan.amount, 10)
    expect(lower.ratio).toBe(plan.ratio)
  })
})

describe('startingLevels', () => {
  it('puts the stop under the last lows and the target twice as far', () => {
    const { entry, stop, target } = startingLevels(100, [
      { low: 97 },
      { low: 96 },
    ])
    expect(entry).toBe(100)
    expect(stop).toBeCloseTo(95.808, 10)
    expect(target - entry).toBeCloseTo((entry - stop) * 2, 10)
  })

  it('stays between 2% and 8% away', () => {
    expect(startingLevels(100, [{ low: 99.9 }]).stop).toBe(98)
    expect(startingLevels(100, [{ low: 40 }]).stop).toBe(92)
    expect(startingLevels(100, []).stop).toBe(98)
  })
})

describe('tidyPrice', () => {
  it('writes a price the way a person would', () => {
    expect(tidyPrice(48_583.27)).toBe(48_580)
    expect(tidyPrice(0.431_72)).toBe(0.4317)
    expect(tidyPrice(0)).toBe(0)
  })
})
