// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { readsTheSame } from '../use-ticker-stream'
import type { TickerSnapshot } from '../use-ticker-stream'

const ticker = (over: Partial<TickerSnapshot> = {}): TickerSnapshot => ({
  last: 64000,
  change24h: 0.012,
  ts: 1,
  ...over,
})

describe('readsTheSame', () => {
  test('a later frame with the same price is not a change', () => {
    expect(readsTheSame(ticker(), ticker({ ts: 2 }))).toBe(true)
  })

  test('a price, a day change or a halt is', () => {
    expect(readsTheSame(ticker(), ticker({ last: 64001 }))).toBe(false)
    expect(readsTheSame(ticker(), ticker({ change24h: 0.013 }))).toBe(false)
    expect(
      readsTheSame(ticker(), ticker({ tradingStatus: 'halted' as never })),
    ).toBe(false)
  })
})
