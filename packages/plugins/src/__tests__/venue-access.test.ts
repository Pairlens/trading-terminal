// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Before you trade" tells people which venues their country opens. It must
 * say what the connectors then do, so each venue is held against its own
 * connector here, for every two-letter code there could be.
 */
import { describe, expect, test } from 'bun:test'

import { binanceCcxtVenue } from '../ccxt-connector/venues/binance'
import { bitfinexCcxtVenue } from '../ccxt-connector/venues/bitfinex'
import { bitgetCcxtVenue } from '../ccxt-connector/venues/bitget'
import { bitvavoCcxtVenue } from '../ccxt-connector/venues/bitvavo'
import { bybitCcxtVenue } from '../ccxt-connector/venues/bybit'
import { coinbaseCcxtVenue } from '../ccxt-connector/venues/coinbase'
import { cryptocomCcxtVenue } from '../ccxt-connector/venues/cryptocom'
import { gateCcxtVenue } from '../ccxt-connector/venues/gate'
import { htxCcxtVenue } from '../ccxt-connector/venues/htx'
import { krakenCcxtVenue } from '../ccxt-connector/venues/kraken'
import { kucoinCcxtVenue } from '../ccxt-connector/venues/kucoin'
import { resolveKucoinCcxtUrls } from '../ccxt-connector/venues/kucoin-regions'
import { mexcCcxtVenue } from '../ccxt-connector/venues/mexc'
import { okxCcxtVenue } from '../ccxt-connector/venues/okx'
import { resolveOkxCcxtUrls } from '../ccxt-connector/venues/okx-regions'
import { upbitCcxtVenue } from '../ccxt-connector/venues/upbit'
import { hyperliquidConnector } from '../exchange-connector/hyperliquid'
import { binanceFuturesCcxtVenue } from '../ccxt-futures-connector/venues/binance-futures'
import { bybitFuturesCcxtVenue } from '../ccxt-futures-connector/venues/bybit-futures'
import { krakenFuturesCcxtVenue } from '../ccxt-futures-connector/venues/kraken-futures'
import { kucoinFuturesCcxtVenue } from '../ccxt-futures-connector/venues/kucoin-futures'
import { okxFuturesCcxtVenue } from '../ccxt-futures-connector/venues/okx-futures'
import { kalshiPredictionVenue } from '../prediction-connector/venues/kalshi'
import { polymarketPredictionVenue } from '../prediction-connector/venues/polymarket'
import { venueAccess } from '../venue-access'

type Checked = {
  geoCheck?: (country: string, capability: string) => void
  tradeGeoCheck?: (slot: never) => void
}

const VENUES: Record<string, Checked> = {
  binance: binanceCcxtVenue,
  bitfinex: bitfinexCcxtVenue,
  bitget: bitgetCcxtVenue,
  bitvavo: bitvavoCcxtVenue,
  bybit: bybitCcxtVenue,
  coinbase: coinbaseCcxtVenue,
  cryptocom: cryptocomCcxtVenue,
  gate: gateCcxtVenue,
  htx: htxCcxtVenue,
  kraken: krakenCcxtVenue,
  mexc: mexcCcxtVenue,
  okx: okxCcxtVenue,
  upbit: upbitCcxtVenue,
  'binance-futures': binanceFuturesCcxtVenue,
  'bybit-futures': bybitFuturesCcxtVenue,
  'kraken-futures': krakenFuturesCcxtVenue,
  'kucoin-futures': kucoinFuturesCcxtVenue,
  'okx-futures': okxFuturesCcxtVenue,
  hyperliquid: hyperliquidConnector,
  kalshi: kalshiPredictionVenue,
  polymarket: polymarketPredictionVenue,
}

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
const CODES = ['', ...LETTERS.flatMap((a) => LETTERS.map((b) => a + b))]

const refuses = (check: () => void): boolean => {
  try {
    check()
    return false
  } catch {
    return true
  }
}

describe('venueAccess says what the connectors do', () => {
  for (const [id, venue] of Object.entries(VENUES)) {
    test(id, () => {
      for (const code of CODES) {
        const prices = refuses(() =>
          venue.geoCheck?.(code, 'market-data:candles'),
        )
        const orders =
          refuses(() => venue.geoCheck?.(code, 'trading:orders')) ||
          refuses(() => venue.tradeGeoCheck?.({ country: code } as never))
        const said = venueAccess(id, code).kind
        expect(`${id}/${code} ${said === 'refused'}`).toBe(
          `${id}/${code} ${prices}`,
        )
        expect(`${id}/${code} ${said === 'look'}`).toBe(
          `${id}/${code} ${orders && !prices}`,
        )
      }
    })
  }

  test('KuCoin refuses in its address table, not in a check', () => {
    expect((kucoinCcxtVenue as Checked).geoCheck).toBeUndefined()
    for (const code of CODES) {
      const urls = resolveKucoinCcxtUrls(code)
      const said = venueAccess('kucoin', code)
      if (!urls) expect(said.kind).toBe('refused')
      else if (urls.tradingRest === urls.rest) expect(said.kind).toBe('open')
      else {
        expect(said).toEqual({
          kind: 'regional',
          host: new URL(urls.tradingRest).host,
        })
      }
    }
  })

  test('the address it names is the one orders are signed for', () => {
    for (const code of CODES) {
      const { hostname } = resolveOkxCcxtUrls(code, { authed: true })
      const said = venueAccess('okx', code)
      if (said.kind === 'regional') expect(said.host).toBe(hostname)
      else expect(hostname).toBe('www.okx.com')
    }
    expect(venueAccess('okx', 'ES')).toEqual({
      kind: 'regional',
      host: 'eea.okx.com',
    })
    expect(venueAccess('bybit', 'es')).toEqual({
      kind: 'regional',
      host: 'bybit.nl',
    })
    expect(venueAccess('binance', 'US')).toEqual({
      kind: 'regional',
      host: 'binance.us',
    })
    expect(venueAccess('upbit', 'TH')).toEqual({
      kind: 'regional',
      host: 'th-api.upbit.com',
    })
  })

  test('nobody is refused before they have said where they live', () => {
    for (const id of [...Object.keys(VENUES), 'kucoin']) {
      expect(venueAccess(id, '').kind).toBe('open')
    }
  })
})
