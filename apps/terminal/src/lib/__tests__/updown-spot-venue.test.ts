// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Pinned against the REAL connector manifests. The lookup used to ask for asset
 * class 'cex', which no connector has ever declared, so it matched nothing and
 * the card read whatever exchange the user preferred. A hand-made fixture would
 * have repeated the mistake and passed.
 */
import { describe, expect, it } from 'bun:test'
import { binanceMarketConnectorManifest } from '@pairlens/plugins/exchange-connector/binance'
import { krakenMarketConnectorManifest } from '@pairlens/plugins/exchange-connector/kraken'
import { okxMarketConnectorManifest } from '@pairlens/plugins/exchange-connector/okx'

import {
  pickUpDownSpotVenue,
  spotVenueFor,
  updownSpotPrice,
} from '../predictions/updown-spot-venue'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

const active = (...manifests: Array<PluginManifest>) =>
  manifests.map(
    (manifest) => ({ manifest, status: 'active' }) as unknown as PluginInstance,
  )

describe('pickUpDownSpotVenue', () => {
  const all = active(
    okxMarketConnectorManifest,
    binanceMarketConnectorManifest,
    krakenMarketConnectorManifest,
  )

  it('reads a dollar contract off a dollar tape, whatever the user prefers', () => {
    expect(pickUpDownSpotVenue(all, 'BTC-USD', 'okx')).toEqual({
      market: 'kraken',
      label: 'Kraken',
    })
    expect(pickUpDownSpotVenue(all, 'BTC-USDT', 'okx').market).toBe('binance')
  })

  it('falls back to the preferred exchange when that one is not installed', () => {
    const only = active(okxMarketConnectorManifest)
    expect(pickUpDownSpotVenue(only, 'BTC-USD', 'okx')).toEqual({
      market: 'okx',
      label: 'OKX',
    })
  })

  it('names a venue that serves the ticker and the tape the card draws', () => {
    const served = krakenMarketConnectorManifest.capabilities
      .filter((c) => c.markets.includes(spotVenueFor('BTC-USD')))
      .map((c) => c.id)
    expect(served).toContain('market-data:ticker')
    expect(served).toContain('market-data:trades')
    expect(served).toContain('market-data:history')
  })
})

describe('updownSpotPrice', () => {
  const snapshot = (market: string, symbol: string, price: number) => ({
    market,
    tickers: [{ symbol, price, change24h: 0, volume24h: 0 }],
    ts: 0,
  })

  it('takes the pair its own venue quotes, whatever order they arrive in', () => {
    const all = [
      snapshot('bitfinex', 'BTC-USD', 47_272),
      snapshot('kraken', 'BTC-USD', 47_194),
    ]
    expect(updownSpotPrice(all, 'BTC-USD')).toBe(47_194)
  })

  it('takes another venue rather than none, and never another currency', () => {
    const all = [
      snapshot('okx', 'BTC-USDT', 47_245),
      snapshot('coinbase', 'BTC-USD', 47_198),
    ]
    expect(updownSpotPrice(all, 'BTC-USD')).toBe(47_198)
    expect(updownSpotPrice(all.slice(0, 1), 'BTC-USD')).toBeUndefined()
  })
})
