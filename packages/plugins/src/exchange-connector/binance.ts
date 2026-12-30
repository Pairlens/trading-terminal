// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Binance, spot and perpetual futures: two connectors on one key.
 *
 * What Binance says and means is in `src/exchanges/binance.ts` of our exchange
 * library and the files next to it. Here is what Pairlens wants to know about
 * it.
 *
 * Somebody in the US gets Binance.US, which has coins and no futures. So the
 * futures connector is not for them at all, and says so before it asks for
 * anything. Paper accounts live in Binance's demo trading, which is one for
 * everybody.
 */

import { GeoRestrictedError } from '@pairlens/market-engine/errors'
import { binance } from '@pairlens/fast-exchange-connectors/binance'
import { binanceFutures } from '@pairlens/fast-exchange-connectors/binance-futures'
import { createCexConnectorManifest } from '../cex-connector'
import { createCexFuturesConnectorManifest } from './futures-manifest'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Timeframe } from '@pairlens/shared/types'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/binance-market-connector.png'
const HEADER_IMAGE =
  'https://public.bnbstatic.com/image/cms/blog/20240531/6422bedf-f72e-44e8-be9e-bf77d329bdbd.png'

const TIMEFRAMES: Array<Timeframe> = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '1d',
  '3d',
  '1w',
  '1M',
]

/** Of BTC. Most contracts take less, and less the larger the position. */
export const BINANCE_FUTURES_MAX_LEVERAGE = 125

/** What `connect-a-key` screens ask for. */
const ADAPTER_INFO = {
  capabilities: ['read', 'trade'],
  credentialSchema: [
    { key: 'apiKey', label: 'API Key', type: 'text', required: true },
    { key: 'apiSecret', label: 'API Secret', type: 'secret', required: true },
  ],
  supportedTimeframes: TIMEFRAMES,
  iconUrl: ICON_URL,
  triggerOrders: true,
} satisfies Partial<MarketAdapterInfo>

export const BINANCE_ADAPTER_INFO: MarketAdapterInfo = {
  ...ADAPTER_INFO,
  marketId: 'binance',
  displayName: 'Binance',
  assetClasses: ['crypto-spot'],
  brackets: true,
}

export const BINANCE_FUTURES_ADAPTER_INFO: MarketAdapterInfo = {
  ...ADAPTER_INFO,
  marketId: 'binance-futures',
  displayName: 'Binance Futures',
  assetClasses: ['crypto-perp'],
  maxLeverage: BINANCE_FUTURES_MAX_LEVERAGE,
}

export const binanceMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'binance-market-connector',
    name: 'Binance Market Connector',
    displayName: 'Binance',
    marketId: 'binance',
    icon: ICON_URL,
    abbr: 'BN',
    triggerOrders: true,
    brackets: true,
    tickerSnapshot: true,
    trades: true,
    headerImage: HEADER_IMAGE,
  })

export const binanceFuturesMarketConnectorManifest: PluginManifest =
  createCexFuturesConnectorManifest({
    id: 'binance-futures-market-connector',
    name: 'Binance Futures Market Connector',
    displayName: 'Binance Futures',
    marketId: 'binance-futures',
    icon: ICON_URL,
    abbr: 'BNF',
    timeframes: TIMEFRAMES,
    maxLeverage: BINANCE_FUTURES_MAX_LEVERAGE,
    triggerOrders: true,
    // One key for both, so nobody has to type it twice.
    credentialAlias: 'binance',
    headerImage: HEADER_IMAGE,
  })

const COMMON = {
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
  ],
  keyOf: ({ apiKey, apiSecret }) => ({
    apiKey: apiKey.trim(),
    secret: apiSecret.trim(),
  }),
  // Not every key somebody practises with is one of these.
  aboutKey: (words, { mode }) =>
    mode === 'paper'
      ? `${words}. Binance's practice keys are made at demo.binance.com, and one is good for coins and futures`
      : words,
  defaultMode: 'paper',
} satisfies Partial<Connector>

export const binanceConnector: Connector = {
  ...COMMON,
  file: binance,
  kind: 'spot',
  marketId: 'binance',
}

export const binanceFuturesConnector: Connector = {
  ...COMMON,
  file: binanceFutures,
  kind: 'perp',
  marketId: 'binance-futures',
  interestIsAskedEach: true,
  geoCheck: (country) => {
    if (country.toUpperCase() === 'US') {
      throw new GeoRestrictedError(binanceFutures.name, country)
    }
  },
}

export const createBinanceMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(binanceConnector, manifest, options)

export const createBinanceFuturesMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance =>
  createConnectorPlugin(binanceFuturesConnector, manifest, options)
