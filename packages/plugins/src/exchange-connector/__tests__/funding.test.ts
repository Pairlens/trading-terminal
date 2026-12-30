// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a panel may ask about funding, and how far a series has moved. */
import { describe, expect, it } from 'bun:test'

import { changeOverSeries } from '../funding'
import { parseFundingRequest } from '../funding-request'

describe('parseFundingRequest', () => {
  it('defaults to a full rates sweep', () => {
    expect(parseFundingRequest({})).toEqual({ action: 'funding-rates' })
  })

  it('carries the pair list through both scoped actions', () => {
    expect(
      parseFundingRequest({
        action: 'open-interest',
        pairs: ['BTC-USDT-USDT'],
      }),
    ).toEqual({ action: 'open-interest', pairs: ['BTC-USDT-USDT'] })
  })

  it('refuses a history request with no contract', () => {
    expect(() => parseFundingRequest({ action: 'funding-history' })).toThrow()
    expect(() => parseFundingRequest({ action: 'nonsense' })).toThrow()
  })
})

describe('changeOverSeries', () => {
  it('is null unless both ends can be divided', () => {
    expect(changeOverSeries([])).toBeNull()
    expect(changeOverSeries([5])).toBeNull()
    expect(changeOverSeries([0, 100])).toBeNull()
  })

  it('measures the ends of the window, not the extremes inside it', () => {
    expect(changeOverSeries([100, 400, 50])).toBeCloseTo(-0.5, 10)
  })
})
