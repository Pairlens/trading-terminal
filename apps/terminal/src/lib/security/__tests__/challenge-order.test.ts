// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { challengeOrder } from '../challenge-order'

const ask = (over: Record<string, unknown> = {}) =>
  challengeOrder({ side: 'buy', pair: 'BTC-USDT', size: '500', ...over })

describe('challengeOrder', () => {
  it('says the amount in the currency it was typed in', () => {
    expect(ask({ tgtCcy: 'quote_ccy' })?.amount).toEqual({
      value: 500,
      unit: 'USDT',
    })
    expect(ask({ size: '0.02', side: 'sell' })).toEqual({
      side: 'sell',
      pair: 'BTC-USDT',
      amount: { value: 0.02, unit: 'BTC' },
    })
  })

  it('names a perp without its size, which the venue counts in contracts', () => {
    expect(ask({ pair: 'BTC-USDT-USDT', size: '3' })).toEqual({
      side: 'buy',
      pair: 'BTC-USDT',
    })
  })

  it('stays quiet about anything that does not read as a pair', () => {
    expect(
      ask({ pair: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263-SOL' }),
    ).toBeUndefined()
    expect(ask({ pair: '770451' })).toBeUndefined()
    expect(ask({ side: undefined })).toBeUndefined()
  })

  it('leaves out an amount it cannot read', () => {
    expect(ask({ size: 'all' })?.amount).toBeUndefined()
    expect(ask({ size: '0' })?.amount).toBeUndefined()
  })
})
