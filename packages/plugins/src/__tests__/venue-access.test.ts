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

import {
  binanceConnector,
  binanceFuturesConnector,
} from '../exchange-connector/binance'
import { bitgetConnector } from '../exchange-connector/bitget'
import {
  bybitConnector,
  bybitFuturesConnector,
} from '../exchange-connector/bybit'
import { bitfinexConnector } from '../exchange-connector/bitfinex'
import { bitvavoConnector } from '../exchange-connector/bitvavo'
import { coinbaseConnector } from '../exchange-connector/coinbase'
import { cryptocomConnector } from '../exchange-connector/cryptocom'
import { gateConnector } from '../exchange-connector/gate'
import { htxConnector } from '../exchange-connector/htx'
import { hyperliquidConnector } from '../exchange-connector/hyperliquid'
import { kalshiConnector } from '../exchange-connector/kalshi'
import {
  krakenConnector,
  krakenFuturesConnector,
} from '../exchange-connector/kraken'
import {
  kucoinConnector,
  kucoinFuturesConnector,
} from '../exchange-connector/kucoin'
import { mexcConnector } from '../exchange-connector/mexc'
import { okxConnector, okxFuturesConnector } from '../exchange-connector/okx'
import { polymarketConnector } from '../exchange-connector/polymarket'
import { upbitConnector } from '../exchange-connector/upbit'
import { tapConnectors } from '../test-utils/tapped-connectors'
import { hasLiveAccounts, venueAccess } from '../venue-access'
import { whyNot } from '../venue-countries'

type Checked = {
  geoCheck?: (country: string, capability: string) => void
  tradeGeoCheck?: (slot: never) => void
  accountGeoCheck?: (slot: never) => void
}

const VENUES: Record<string, Checked> = {
  binance: binanceConnector,
  bitfinex: bitfinexConnector,
  bitget: bitgetConnector,
  bitvavo: bitvavoConnector,
  bybit: bybitConnector,
  coinbase: coinbaseConnector,
  cryptocom: cryptocomConnector,
  gate: gateConnector,
  htx: htxConnector,
  kraken: krakenConnector,
  kucoin: kucoinConnector,
  mexc: mexcConnector,
  okx: okxConnector,
  upbit: upbitConnector,
  'binance-futures': binanceFuturesConnector,
  'bybit-futures': bybitFuturesConnector,
  'kraken-futures': krakenFuturesConnector,
  'kucoin-futures': kucoinFuturesConnector,
  'okx-futures': okxFuturesConnector,
  hyperliquid: hyperliquidConnector,
  kalshi: kalshiConnector,
  polymarket: polymarketConnector,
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

  test('the address it names is the one an account is asked at', async () => {
    const okx = tapConnectors().find(({ market }) => market === 'okx')!
    const plugin = okx.create(okx.manifest)
    for (const code of CODES) {
      const said = venueAccess('okx', code)
      if (said.kind === 'look') continue
      const mine = { credentialId: `from ${code}`, mode: 'live', country: code }
      await plugin.initialize?.({ ...okx.account, ...mine })
      okx.sent.length = 0
      await plugin.execute({
        capability: 'trading:orders',
        params: {
          ...{ ...mine, market: 'okx', pair: okx.pair, action: 'cancel' },
          orderId: '77',
        },
        context: {
          ...{ market: 'okx', pair: okx.pair, timeframe: '1m' },
          ...{ mode: 'live', country: code },
        },
      })
      expect(`${code} ${okx.sent.at(-1)?.host}`).toBe(
        `${code} ${said.kind === 'regional' ? said.host : 'www.okx.com'}`,
      )
    }
    await plugin.destroy?.()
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
