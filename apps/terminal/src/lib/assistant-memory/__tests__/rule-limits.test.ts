// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { canSetLimit, limitInForce, limitPatch } from '../rule-limits'

const NONE = {
  maxDailyLoss: 0,
  dailyLossAction: 'off',
  maxDailyTrades: 0,
  dailyTradesAction: 'off',
  resetInterval: 'daily',
} as const

const LOSS = { kind: 'daily_loss_percent', value: 3 } as const
const TRADES = { kind: 'trades_per_day', value: 5 } as const

describe('a rule as a limit', () => {
  test('does what the button says: orders stop there, that day', () => {
    for (const limit of [LOSS, TRADES]) {
      const after = { ...NONE, ...limitPatch(limit) }
      expect(canSetLimit(NONE, limit)).toBe(true)
      expect(limitInForce(after, limit.kind)).toBe(limit.value)
      // Set, so there is nothing left to ask.
      expect(canSetLimit(after, limit)).toBe(false)
    }
  })

  test('never loosens one that is there', () => {
    const strict = { ...NONE, ...limitPatch({ ...LOSS, value: 2 }) }
    expect(canSetLimit(strict, LOSS)).toBe(false)
    expect(canSetLimit(strict, { ...LOSS, value: 1 })).toBe(true)
  })

  test('one that only warns is not one that stops', () => {
    const warns = { ...NONE, maxDailyLoss: 3, dailyLossAction: 'warn' } as const
    expect(limitInForce(warns, LOSS.kind)).toBeNull()
    expect(canSetLimit(warns, LOSS)).toBe(true)
  })

  test('leaves alone a limit that counts by the week', () => {
    const weekly = { ...NONE, resetInterval: 'weekly' } as const
    expect(canSetLimit(weekly, LOSS)).toBe(true)
    expect(
      canSetLimit(
        { ...weekly, maxDailyTrades: 20, dailyTradesAction: 'block_all' },
        LOSS,
      ),
    ).toBe(false)
  })
})
