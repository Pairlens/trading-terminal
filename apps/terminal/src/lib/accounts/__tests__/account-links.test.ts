// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { tradeRefFor } from '../account-links'
import type { MarketRef } from '@pairlens/shared/market-ref'

describe('where "Start trading" goes', () => {
  const perp: MarketRef = {
    cls: 'perp',
    market: 'okx-futures',
    id: 'BTC-USDT-USDT',
  }
  const okx = { kind: 'exchange', venue: 'okx' } as const

  it('goes back to the futures ticket that asked for the account', () => {
    const spot: MarketRef = { cls: 'spot', market: 'okx', id: 'ETH-USDT' }
    expect(tradeRefFor(okx, [perp, spot])).toEqual(perp)
  })

  it('looks further back when the account cannot trade there', () => {
    const other: MarketRef = { cls: 'spot', market: 'gate', id: 'BTC-USDT' }
    expect(tradeRefFor(okx, [other, perp])).toEqual(perp)
  })

  it('has a first market for a venue never opened', () => {
    expect(tradeRefFor(okx)).toEqual({
      cls: 'spot',
      market: 'okx',
      id: 'BTC-USDT',
    })
  })
})
