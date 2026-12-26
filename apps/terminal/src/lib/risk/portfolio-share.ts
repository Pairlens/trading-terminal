// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A closed trade as a share of the portfolio, in percent.
 *
 * The daily loss limit is a percentage, and fills arrive in money. They were
 * compared as they came, so "3%" stopped people after losing 3 USDT, whatever
 * their accounts held, and let an account of 20 USDT lose 15% of itself first.
 *
 * Every doubt here is settled on the careful side: a loss may count for more
 * than it was, never for less, and a gain only ever for less.
 */
import { priceUsdFor } from './position-size'
import type { BalanceRecord } from '@/stores/balances-store'
import { ownedBalances } from '@/stores/balances-store'

export type ClosedTrade = {
  /** What it made or lost, in the quote currency. Negative is a loss. */
  realized: number
  /** What the closed part had cost to open, in the same currency. */
  cost: number
  /** The most its venue lends: 1 where a position is paid for in full. */
  leverage: number
}

export type PortfolioReading = {
  /** Dollars per unit of `realized`, null when the quote has no price. */
  unitUsd: number | null
  /** What the accounts hold in dollars, null when nobody could say. */
  portfolioUsd: number | null
}

const UNREAD: PortfolioReading = { unitUsd: null, portfolioUsd: null }

export function shareOfPortfolio(
  { realized, cost, leverage }: ClosedTrade,
  reading: PortfolioReading | null,
): number {
  const { unitUsd, portfolioUsd } = reading ?? UNREAD
  const ofItself = cost > 0 ? (realized / cost) * 100 : 0
  if (unitUsd === null || portfolioUsd === null || !(portfolioUsd > 0)) {
    // The account paid for this position, so it held at least what the
    // position cost, less what the venue lent. Measured against that, a loss
    // comes out too big rather than too small.
    return realized < 0 ? ofItself * Math.max(1, leverage) : 0
  }
  const share = ((realized * unitUsd) / portfolioUsd) * 100
  // A holding without a price makes the portfolio look small. That is fine for
  // a loss, but a gain blown up that way would hide the next one.
  return realized > 0 ? Math.min(share, ofItself) : share
}

/**
 * What a set of accounts holds, in dollars. A currency nobody has a price for
 * counts as nothing.
 */
export function worthUsd(
  balances: ReadonlyArray<BalanceRecord>,
  prices: Map<string, number>,
): number {
  return ownedBalances(balances).reduce(
    (sum, { total, currency }) =>
      sum + Number(total) * (priceUsdFor(currency, prices) ?? 0),
    0,
  )
}
