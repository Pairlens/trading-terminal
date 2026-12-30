// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Before you trade" tells people which venues their country opens. It must
 * say what the connectors then do, so each venue is held against its own
 * connector here, for every two-letter code there could be. Where a venue may
 * not be used is a list of ours (`venue-countries.ts`), which goes further
 * than what a connector refuses by itself, never less far.
 */
import { describe, expect, test } from 'bun:test'

import { bitfinexCcxtVenue } from '../ccxt-connector/venues/bitfinex'
import { bitgetCcxtVenue } from '../ccxt-connector/venues/bitget'
import { bitvavoCcxtVenue } from '../ccxt-connector/venues/bitvavo'
import { cryptocomCcxtVenue } from '../ccxt-connector/venues/cryptocom'
import { htxCcxtVenue } from '../ccxt-connector/venues/htx'
import { mexcCcxtVenue } from '../ccxt-connector/venues/mexc'
import { resolveOkxCcxtUrls } from '../ccxt-connector/venues/okx-regions'
import { upbitCcxtVenue } from '../ccxt-connector/venues/upbit'
import {
  binanceConnector,
  binanceFuturesConnector,
} from '../exchange-connector/binance'
import {
  bybitConnector,
  bybitFuturesConnector,
} from '../exchange-connector/bybit'
import { coinbaseConnector } from '../exchange-connector/coinbase'
import { gateConnector } from '../exchange-connector/gate'
import { hyperliquidConnector } from '../exchange-connector/hyperliquid'
import {
  krakenConnector,
  krakenFuturesConnector,
} from '../exchange-connector/kraken'
import {
  kucoinConnector,
  kucoinFuturesConnector,
} from '../exchange-connector/kucoin'
import { okxConnector, okxFuturesConnector } from '../exchange-connector/okx'
import { kalshiPredictionVenue } from '../prediction-connector/venues/kalshi'
import { polymarketPredictionVenue } from '../prediction-connector/venues/polymarket'
import { hasLiveAccounts, venueAccess } from '../venue-access'
import { whyNot } from '../venue-countries'

type Checked = {
  geoCheck?: (country: string, capability: string) => void
  tradeGeoCheck?: (slot: never) => void
  accountGeoCheck?: (slot: never) => void
}

const VENUES: Record<string, Checked> = {
  binance: binanceConnector,
  bitfinex: bitfinexCcxtVenue,
  bitget: bitgetCcxtVenue,
  bitvavo: bitvavoCcxtVenue,
  bybit: bybitConnector,
  coinbase: coinbaseConnector,
  cryptocom: cryptocomCcxtVenue,
  gate: gateConnector,
  htx: htxCcxtVenue,
  kraken: krakenConnector,
  kucoin: kucoinConnector,
  mexc: mexcCcxtVenue,
  okx: okxConnector,
  upbit: upbitCcxtVenue,
  'binance-futures': binanceFuturesConnector,
  'bybit-futures': bybitFuturesConnector,
  'kraken-futures': krakenFuturesConnector,
  'kucoin-futures': kucoinFuturesConnector,
  'okx-futures': okxFuturesConnector,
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

const live = (country: string) => ({ mode: 'live', country }) as never

describe('venueAccess says what the connectors do', () => {
  for (const [id, venue] of Object.entries(VENUES)) {
    test(id, () => {
      for (const code of CODES) {
        const prices = refuses(() =>
          venue.geoCheck?.(code, 'market-data:candles'),
        )
        const orders =
          refuses(() => venue.geoCheck?.(code, 'trading:orders')) ||
          refuses(() => venue.tradeGeoCheck?.(live(code))) ||
          refuses(() => venue.accountGeoCheck?.(live(code)))
        expect(`${id}/${code} ${hasLiveAccounts(id, code)}`).toBe(
          `${id}/${code} ${!refuses(() => venue.accountGeoCheck?.(live(code)))}`,
        )
        const said = venueAccess(id, code).kind
        expect(`${id}/${code} ${said === 'refused'}`).toBe(
          `${id}/${code} ${prices}`,
        )
        const isClosed = whyNot(id, code) !== null
        expect(`${id}/${code} ${said === 'look'}`).toBe(
          `${id}/${code} ${isClosed && !prices}`,
        )
        // What a connector refuses has a reason to show.
        if (orders && code !== 'UK') {
          expect(`${id}/${code} ${isClosed}`).toBe(`${id}/${code} true`)
        }
      }
    })
  }

  test('the address it names is the one orders are signed for', () => {
    for (const code of CODES) {
      const { hostname } = resolveOkxCcxtUrls(code, { authed: true })
      const said = venueAccess('okx', code)
      if (said.kind === 'look') continue
      if (said.kind === 'regional') expect(said.host).toBe(hostname)
      else expect(hostname).toBe('www.okx.com')
    }
    expect(venueAccess('okx', 'ES')).toEqual({
      kind: 'regional',
      host: 'eea.okx.com',
    })
    expect(venueAccess('bybit', 'es')).toEqual({
      kind: 'regional',
      host: 'bybit.eu',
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
    for (const id of Object.keys(VENUES)) {
      expect(venueAccess(id, '').kind).toBe('open')
    }
  })
})
