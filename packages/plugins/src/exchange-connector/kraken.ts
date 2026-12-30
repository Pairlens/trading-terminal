// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Kraken, spot and perpetual futures: two connectors on one key.
 *
 * What Kraken says and means is in
 * `packages/exchange-connectors/src/exchanges/kraken.ts` and the files next to
 * it. Here is what Pairlens wants to know about it.
 *
 * The futures used to be an exchange of their own, with keys of their own from
 * futures.kraken.com and a practice site. Both belong to the connection Kraken
 * switches off in March 2027. The new one takes the key of a Kraken account,
 * the same as for coins. There is nowhere to practise on either, so a paper
 * order goes to Kraken to be looked over, and is never carried out.
 */

import { kraken } from '@pairlens/fast-exchange-connectors/kraken'
import { krakenFutures } from '@pairlens/fast-exchange-connectors/kraken-futures'
import { createCexConnectorManifest } from '../cex-connector'
import { createCexFuturesConnectorManifest } from '../ccxt-futures-connector/manifest'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Timeframe } from '@pairlens/shared/types'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/kraken-market-connector.png'
const HEADER_IMAGE =
  'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=600&q=80'

export const KRAKEN_TIMEFRAMES: Array<Timeframe> = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '1d',
  '1w',
]

/** Bitcoin, ether and solana take this much. Most contracts take 10 or 20. */
export const KRAKEN_FUTURES_MAX_LEVERAGE = 100

/** What `connect-a-key` screens ask for. */
const ADAPTER_INFO = {
  capabilities: ['read', 'trade'],
  credentialSchema: [
    { key: 'apiKey', label: 'API Key', type: 'text', required: true },
    { key: 'apiSecret', label: 'API Secret', type: 'secret', required: true },
  ],
  supportedTimeframes: KRAKEN_TIMEFRAMES,
  iconUrl: ICON_URL,
  triggerOrders: true,
} satisfies Partial<MarketAdapterInfo>

export const KRAKEN_ADAPTER_INFO: MarketAdapterInfo = {
  ...ADAPTER_INFO,
  marketId: 'kraken',
  displayName: 'Kraken',
  assetClasses: ['crypto-spot'],
}

export const KRAKEN_FUTURES_ADAPTER_INFO: MarketAdapterInfo = {
  ...ADAPTER_INFO,
  marketId: 'kraken-futures',
  displayName: 'Kraken Futures',
  assetClasses: ['crypto-perp'],
  maxLeverage: KRAKEN_FUTURES_MAX_LEVERAGE,
  requiresDesktop: true,
}

export const krakenMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'kraken-market-connector',
    name: 'Kraken Market Connector',
    displayName: 'Kraken',
    marketId: 'kraken',
    icon: ICON_URL,
    abbr: 'KR',
    triggerOrders: true,
    tickerSnapshot: true,
    trades: true,
    headerImage: HEADER_IMAGE,
  })

export const krakenFuturesMarketConnectorManifest: PluginManifest =
  createCexFuturesConnectorManifest({
    id: 'kraken-futures-market-connector',
    name: 'Kraken Futures Market Connector',
    displayName: 'Kraken Futures',
    marketId: 'kraken-futures',
    icon: ICON_URL,
    abbr: 'KRF',
    timeframes: KRAKEN_TIMEFRAMES,
    maxLeverage: KRAKEN_FUTURES_MAX_LEVERAGE,
    // Its prices and its accounts are closed to every web page.
    requiresDesktop: true,
    triggerOrders: true,
    // One key for both, so nobody has to type it twice.
    credentialAlias: 'kraken',
    headerImage: HEADER_IMAGE,
  })

const NOT_KNOWN_THERE = /invalid (key|signature)/i

/** Somebody may be trying the key that Kraken Futures used to have. */
const whereKeysAreFrom: Connector['aboutKey'] = (words) =>
  NOT_KNOWN_THERE.test(words)
    ? `${words}. Keys are made at kraken.com, under Settings and API, and one key is for coins and futures. A key from futures.kraken.com does not work in Pairlens any more`
    : words

const COMMON = {
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
  ],
  keyOf: ({ apiKey, apiSecret }) => ({
    apiKey: apiKey.trim(),
    secret: apiSecret.trim(),
  }),
  aboutKey: whereKeysAreFrom,
  defaultMode: 'paper',
} satisfies Partial<Connector>

export const krakenConnector: Connector = {
  ...COMMON,
  file: kraken,
  kind: 'spot',
  marketId: 'kraken',
}

export const krakenFuturesConnector: Connector = {
  ...COMMON,
  file: krakenFutures,
  kind: 'perp',
  marketId: 'kraken-futures',
}

export const createKrakenMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(krakenConnector, manifest, options)

export const createKrakenFuturesMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance =>
  createConnectorPlugin(krakenFuturesConnector, manifest, options)
