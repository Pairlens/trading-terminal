// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the portfolio is worth right after a trade closed, for the daily loss
 * limit: all accounts with money, or all paper accounts, never both.
 */
import { priceUsdFor } from './position-size'
import { worthUsd } from './portfolio-share'
import type { AccountMode, MeteredTrade } from './loss-meter'
import type { PortfolioReading } from './portfolio-share'
import { venueOrderSize } from '@/lib/futures/contract-size'
import { splitPairAssets } from '@/lib/pairs'
import { getBalances } from '@/stores/balances-store'
import { useCredentialsStore } from '@/stores/credentials-store'
import { lookupPredictionOutcome } from '@/stores/prediction-directory-store'
import { useWalletsStore } from '@/stores/wallets-store'

/** Older than this, a balance no longer says what the account holds. */
export const STALE_MS = 5 * 60_000

/** The accounts of a venue share a key, so `id@venue` belongs to `id`. */
function modeOf(scope: string): AccountMode | null {
  const id = scope.split('@')[0]
  const credential = useCredentialsStore
    .getState()
    .credentials.find((c) => c.id === id)
  if (credential) return credential.mode
  return useWalletsStore.getState().wallets.some((w) => w.id === id)
    ? 'live'
    : null
}

export async function readPortfolio(
  { scope, market, pair, mode }: MeteredTrade,
  {
    refresh,
    pricesFor,
  }: {
    /** Ask the exchange what the account that traded holds now. */
    refresh: () => Promise<void>
    pricesFor: (
      currencies: Array<string>,
      venues: Array<string>,
    ) => Promise<Map<string, number>>
  },
): Promise<PortfolioReading> {
  const [contract] = await Promise.all([
    venueOrderSize(market, pair, 1),
    refresh(),
  ])
  const held = getBalances().filter((b) => modeOf(b.credentialId) === mode)
  const quote = lookupPredictionOutcome(pair)
    ? 'USD'
    : splitPairAssets(pair.toUpperCase()).quote
  const prices = await pricesFor(
    [...new Set([quote, ...held.map((b) => b.currency)])],
    [...new Set([market, ...held.map((b) => b.market)])],
  )

  const quoteUsd = priceUsdFor(quote, prices)
  const lastHeard = Math.max(
    0,
    ...held.filter((b) => b.credentialId === scope).map((b) => b.updatedAt),
  )
  return {
    unitUsd:
      quoteUsd === null || contract === null
        ? null
        : quoteUsd * (contract.contractSize ?? 1),
    portfolioUsd:
      Date.now() - lastHeard > STALE_MS ? null : worthUsd(held, prices),
  }
}
