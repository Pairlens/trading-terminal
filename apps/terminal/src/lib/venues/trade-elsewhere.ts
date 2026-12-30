// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where else this pair could be traded, for a ticket nothing here can sign
 * for.
 *
 * "Connect your OKX account" is one of two ways on. The other is to trade the
 * same pair on another exchange, and for somebody who already has an account
 * there it is the shorter one, so those come first. One that is closed where
 * they live is no way on.
 */
import { closedHere } from './closed-here'
import { hasCredentialForMarket } from './credential-alias'
import type { MarketOption } from '@/hooks/use-available-markets'
import { alternativeVenuesFor } from '@/lib/market-ref/resolve'

export type TradeElsewhere = {
  /** Exchanges the user has an account on, in the order they are listed. */
  withAccount: Array<MarketOption>
  /** Every exchange worth offering, the ones with an account first. */
  all: Array<MarketOption>
}

export function tradeElsewhere(
  market: string,
  markets: ReadonlyArray<MarketOption>,
  credentials: Array<{ market: string }>,
  country: string,
): TradeElsewhere {
  const current = markets.find((m) => m.value === market)
  const venues = alternativeVenuesFor(current, markets).filter(
    (v) => closedHere(v.value, { country }) === null,
  )
  const withAccount = venues.filter((v) =>
    hasCredentialForMarket(credentials, v.value),
  )
  const rest = venues.filter((v) => !withAccount.includes(v))
  return { withAccount, all: [...withAccount, ...rest] }
}
