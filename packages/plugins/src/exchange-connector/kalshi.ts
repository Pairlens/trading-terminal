// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Kalshi, where people trade on what will happen.
 *
 * What Kalshi says and means is in
 * `packages/exchange-connectors/src/exchanges/kalshi.ts` and the files next to
 * it. Here is what Pairlens wants to know about it.
 *
 * It lets no web page read it, so it is for the desktop app. Paper is its demo
 * site, which has accounts and keys of its own.
 *
 * In which countries it takes no orders is in `venue-countries.ts`, like for
 * every exchange.
 */

import { kalshi } from '@pairlens/fast-exchange-connectors/kalshi'
import { createPredictionConnectorManifest } from '../prediction-connector/manifest'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Timeframe } from '@pairlens/shared/types'
import type { Connector, ConnectorOptions } from './connector'

// Out of our own files: kalshi.com hands its pictures to nobody else.
const ICON_URL = '/posters/kalshi-market-connector.png'

const TIMEFRAMES: Array<Timeframe> = ['1m', '1h', '1d']

export const KALSHI_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'kalshi',
  displayName: 'Kalshi',
  assetClasses: ['prediction'],
  capabilities: ['read', 'trade'],
  credentialSchema: [
    { key: 'apiKey', label: 'API Key ID', type: 'text', required: true },
    {
      key: 'apiSecret',
      label: 'Private Key (PEM)',
      type: 'secret',
      required: true,
    },
  ],
  supportedTimeframes: TIMEFRAMES,
  iconUrl: ICON_URL,
  triggerOrders: false,
}

export const kalshiMarketConnectorManifest: PluginManifest =
  createPredictionConnectorManifest({
    id: 'kalshi-market-connector',
    name: 'Kalshi Market Connector',
    displayName: 'Kalshi',
    description:
      'Event contracts on Kalshi, the CFTC-regulated prediction exchange',
    marketId: 'kalshi',
    icon: ICON_URL,
    abbr: 'KA',
    timeframes: TIMEFRAMES,
    requiresDesktop: true,
    limitOnly: true,
    marketOrders: 'none',
  })

export const kalshiConnector: Connector = {
  file: kalshi,
  kind: 'outcome',
  marketId: 'kalshi',
  collateral: 'USD',
  /**
   * A new window every quarter of an hour. Its hourly "Directional" ones are
   * something else: a ladder of up to 300 prices under one question.
   *
   * They are settled on an index in dollars, so the pair next to them is in
   * dollars too: over forty windows of each coin on 23 December 2026, Kraken's
   * prices were within 3 basis points of it and those in USDT 10 to 12 above.
   */
  upDown: ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE'].map((asset) => ({
    asset,
    spotPair: `${asset}-USD`,
    horizon: '15m',
    settlementSource: 'CF Benchmarks RTI',
    series: `KX${asset}15M`,
    windowMs: 15 * 60_000,
  })),
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
  ],
  keyOf: ({ apiKey, apiSecret }) => ({
    apiKey: apiKey.trim(),
    secret: apiSecret.trim(),
  }),
  // The library says what to do about each of them.
  aboutKey: (words) => words,
  defaultMode: 'paper',
}

export const createKalshiMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(kalshiConnector, manifest, options)
