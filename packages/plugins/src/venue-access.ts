// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a venue does with a country, said without opening a connection.
 *
 * "Before you trade" shows this while someone picks where they live. It reads
 * the same region tables the connectors route with. The venues whose rule is
 * one line inside the connector repeat it here, and
 * `__tests__/venue-access.test.ts` compares every venue with its connector
 * for every country, so the two cannot drift apart.
 */
import { isEuropean } from '@pairlens/fast-exchange-connectors/core/europe'
import { kucoinTradingHost } from './ccxt-connector/venues/kucoin-regions'
import { isMexcBlocked } from './ccxt-connector/venues/mexc-regions'
import { okxHost } from './ccxt-connector/venues/okx-regions'
import { resolveUpbitHost } from './ccxt-connector/venues/upbit-regions'

export type VenueAccess =
  /** Its usual address. */
  | { kind: 'open' }
  /** An address of its own for this country. */
  | { kind: 'regional'; host: string }
  /** Prices, but no orders. */
  | { kind: 'look' }
  | { kind: 'refused' }

const OPEN: VenueAccess = { kind: 'open' }
const REFUSED: VenueAccess = { kind: 'refused' }

const hosted = (host: string, usual: string): VenueAccess =>
  host === usual ? OPEN : { kind: 'regional', host }

/**
 * Whether somebody from there can have a live account at all. Where not, a key
 * that is shared with the spot connector is of no use to this one: there is no
 * money to show and no position. ByBit EU has coins and no futures.
 */
export const hasLiveAccounts = (market: string, country: string): boolean =>
  !(market === 'bybit-futures' && isEuropean(country))

/** `country` is an ISO code. An empty one is "not said", which refuses nothing. */
export function venueAccess(market: string, country: string): VenueAccess {
  const code = country.toUpperCase()
  const us = code === 'US'
  switch (market) {
    case 'okx':
    case 'okx-futures':
      return hosted(okxHost(code), 'www.okx.com')
    case 'binance':
      return us ? { kind: 'regional', host: 'binance.us' } : OPEN
    case 'binance-futures':
    case 'kucoin-futures':
    case 'bitvavo':
      return us ? REFUSED : OPEN
    case 'bybit':
      if (us) return REFUSED
      return isEuropean(code) ? { kind: 'regional', host: 'bybit.eu' } : OPEN
    case 'bybit-futures':
      if (us) return REFUSED
      return hasLiveAccounts(market, code) ? OPEN : { kind: 'look' }
    case 'kucoin': {
      const host = kucoinTradingHost(code)
      return host ? hosted(host, 'api.kucoin.com') : REFUSED
    }
    case 'mexc':
      return isMexcBlocked(code) ? REFUSED : OPEN
    case 'upbit':
      return hosted(resolveUpbitHost(code), resolveUpbitHost(''))
    case 'hyperliquid':
    case 'polymarket':
      return us ? { kind: 'look' } : OPEN
    default:
      return OPEN
  }
}
