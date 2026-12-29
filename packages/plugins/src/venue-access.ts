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
import { resolveBybitRegion } from './ccxt-connector/venues/bybit-regions'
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
    case 'bybit-futures': {
      const region = resolveBybitRegion(code)
      return region ? hosted(region.hostname, 'bybit.com') : REFUSED
    }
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
