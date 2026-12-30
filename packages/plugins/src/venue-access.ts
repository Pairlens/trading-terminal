// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What somebody can do at a venue from where they live, said without opening a
 * connection.
 *
 * "Before you trade" shows this while someone picks their country. Where a
 * venue may not be used at all is in `venue-countries.ts`, with the reasons.
 * The rest is what the connectors do by themselves: they read the same region
 * tables, the ones whose rule is one line repeat it here, and
 * `__tests__/venue-access.test.ts` compares every venue with its connector
 * for every country, so the two cannot drift apart.
 */
import { isEuropean } from '@pairlens/fast-exchange-connectors/core/europe'
import { isMexcBlocked } from './ccxt-connector/venues/mexc-regions'
import { okxHost } from './ccxt-connector/venues/okx-regions'
import { resolveUpbitHost } from './ccxt-connector/venues/upbit-regions'
import { whyNot } from './venue-countries'
import type { Closed } from './venue-countries'

export type VenueAccess =
  /** Its usual address. */
  | { kind: 'open' }
  /** An address of its own for this country. */
  | { kind: 'regional'; host: string }
  /** Prices, and a way out: no new accounts, and no order that opens. */
  | { kind: 'look'; not: Closed }
  /** Not even prices. */
  | { kind: 'refused'; not: Closed }

const OPEN: VenueAccess = { kind: 'open' }

const hosted = (host: string, usual: string): VenueAccess =>
  host === usual ? OPEN : { kind: 'regional', host }

/**
 * Whether somebody from there can have a live account at all. Where not, a key
 * that is shared with the spot connector is of no use to this one: there is no
 * money to show and no position. ByBit EU has coins and no futures.
 */
export const hasLiveAccounts = (market: string, country: string): boolean =>
  !(market === 'bybit-futures' && isEuropean(country))

/** Venues whose own servers send somebody from there away, prices included. */
const isTurnedAway = (market: string, code: string): boolean => {
  switch (market) {
    case 'binance-futures':
    case 'bitvavo':
    case 'bybit':
    case 'bybit-futures':
    case 'kucoin':
    case 'kucoin-futures':
      return code === 'US'
    case 'mexc':
      return isMexcBlocked(code)
    default:
      return false
  }
}

/** `country` is an ISO code. An empty one is "not said", which refuses nothing. */
export function venueAccess(market: string, country: string): VenueAccess {
  const code = country.toUpperCase()
  const not = whyNot(market, code)
  if (not !== null) {
    return { kind: isTurnedAway(market, code) ? 'refused' : 'look', not }
  }
  switch (market) {
    case 'okx':
    case 'okx-futures':
      return hosted(okxHost(code), 'www.okx.com')
    case 'binance':
      return code === 'US' ? { kind: 'regional', host: 'binance.us' } : OPEN
    case 'bybit':
      return isEuropean(code) ? { kind: 'regional', host: 'bybit.eu' } : OPEN
    case 'upbit':
      return hosted(resolveUpbitHost(code), resolveUpbitHost(''))
    default:
      return OPEN
  }
}
