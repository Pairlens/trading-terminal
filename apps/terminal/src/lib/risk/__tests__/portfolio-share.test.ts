// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { shareOfPortfolio, worthUsd } from '../portfolio-share'
import type { ClosedTrade } from '../portfolio-share'
import type { BalanceRecord } from '@/stores/balances-store'

/** Bought for 100 and sold for `100 + realized`. */
const trade = (realized: number, more?: Partial<ClosedTrade>): ClosedTrade => ({
  realized,
  cost: 100,
  leverage: 1,
  ...more,
})
const holding = (portfolioUsd: number | null, unitUsd: number | null = 1) => ({
  portfolioUsd,
  unitUsd,
})

describe('shareOfPortfolio', () => {
  it('counts a loss as a share of a large portfolio, not as money', () => {
    // The bug: 3 USDT out of 10,000 used to reach a limit of 3%.
    expect(shareOfPortfolio(trade(-3), holding(10_000))).toBeCloseTo(-0.03)
    expect(shareOfPortfolio(trade(-300), holding(10_000))).toBeCloseTo(-3)
  })

  it('stops a small portfolio sooner than money did', () => {
    // And its other side: 2 USDT out of 20 is a tenth of the account, and
    // used to count as 2 against the same limit of 3%.
    expect(shareOfPortfolio(trade(-2), holding(20))).toBeCloseTo(-10)
  })

  it('reads a trade in the currency it was made in', () => {
    // 4,500 won at 1,500 to the dollar is 3 dollars.
    const won = trade(-4500, { cost: 150_000 })
    expect(shareOfPortfolio(won, holding(1000, 1 / 1500))).toBeCloseTo(-0.3)
    // 0.001 BTC at 90,000 is 90.
    const btc = trade(-0.001, { cost: 0.05 })
    expect(shareOfPortfolio(btc, holding(9000, 90_000))).toBeCloseTo(-1)
  })

  describe('when nobody can say what the portfolio is worth', () => {
    const unknown = [null, holding(null), holding(0), holding(1000, null)]

    it('counts a loss as if the position had been the whole account', () => {
      for (const reading of unknown) {
        expect(shareOfPortfolio(trade(-3), reading)).toBeCloseTo(-3)
      }
    })

    it('counts it for more where the venue lends', () => {
      expect(shareOfPortfolio(trade(-3, { leverage: 100 }), null)).toBeCloseTo(
        -300,
      )
    })

    it('does not count a gain', () => {
      for (const reading of unknown) {
        expect(shareOfPortfolio(trade(50), reading)).toBe(0)
      }
    })
  })

  it('never makes a gain bigger than the trade itself was', () => {
    // Most of this portfolio has no price, so it reads as 10 dollars.
    expect(shareOfPortfolio(trade(5), holding(10))).toBeCloseTo(5)
    expect(shareOfPortfolio(trade(5), holding(1000))).toBeCloseTo(0.5)
  })
})

describe('worthUsd', () => {
  const balance = (
    currency: string,
    total: string,
    more?: Partial<BalanceRecord>,
  ): BalanceRecord => ({
    currency,
    total,
    available: total,
    frozen: '0',
    market: 'okx',
    credentialId: 'c1',
    updatedAt: 0,
    ...more,
  })

  it('adds up what has a price', () => {
    const held = [
      balance('USDT', '500'),
      balance('BTC', '0.01'),
      balance('DUST', '9999'),
    ]
    expect(worthUsd(held, new Map([['BTC', 90_000]]))).toBe(1400)
  })

  it('counts an account that is read from two sides once', () => {
    const held = [
      balance('USDT', '500'),
      balance('USDT', '500', {
        credentialId: 'c1@okx-futures',
        market: 'okx-futures',
        sameAsSpot: true,
      }),
    ]
    expect(worthUsd(held, new Map())).toBe(500)
  })
})
