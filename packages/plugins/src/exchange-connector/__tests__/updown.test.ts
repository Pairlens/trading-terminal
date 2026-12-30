// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The two sides of an up/down question, and which of its windows are open. */
import { describe, expect, it } from 'bun:test'

import { openWindows, sideOf } from '../updown'
import type { PredictionEventSummary } from '@pairlens/shared/instrument-types'

describe('sideOf', () => {
  it('reads both venues own vocabulary for the two sides', () => {
    expect(sideOf('Up')).toBe('up')
    expect(sideOf('YES')).toBe('up')
    expect(sideOf('Down')).toBe('down')
    expect(sideOf('no')).toBe('down')
    // A venue nobody has met yet gets no positional guess dressed as a read.
    expect(sideOf('Gavin Newsom')).toBe('unknown')
  })
})

describe('openWindows', () => {
  const at = (closesMs: number, id: string): PredictionEventSummary => ({
    id,
    market: 'polymarket',
    title: id,
    markets: [],
    upDown: {
      asset: 'BTC',
      spotPair: 'BTC-USD',
      horizon: 'hourly',
      opensMs: closesMs - 3_600_000,
      closesMs,
    } as NonNullable<PredictionEventSummary['upDown']>,
  })

  it('drops a settled window gamma still lists as active', () => {
    const now = 1787187600000
    // A May window, still listed three months on.
    const rows = openWindows(
      [at(now - 86_400_000, 'stale'), at(now + 60_000, 'live')],
      now,
    )
    expect(rows.map((r) => r.id)).toEqual(['live'])
  })

  it('orders by what settles soonest', () => {
    const now = 0
    const rows = openWindows(
      [at(3_000, 'third'), at(1_000, 'first'), at(2_000, 'second')],
      now,
    )
    expect(rows.map((r) => r.id)).toEqual(['first', 'second', 'third'])
  })
})
