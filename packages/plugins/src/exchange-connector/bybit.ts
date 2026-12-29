// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * ByBit, spot and perpetual futures: two connectors on one key.
 *
 * What ByBit says and means is in
 * `packages/exchange-connectors/src/exchanges/bybit.ts` and the files next to
 * it. Here is what Pairlens wants to know about it.
 *
 * It takes nobody from the US, not even for prices. Somebody in the European
 * Economic Area is a customer of ByBit EU, a company of its own that has coins
 * and no futures. So over there the futures show their prices, and a key is
 * for coins only. Paper accounts live on one test network, which is for everybody.
 */

import { GeoRestrictedError } from '@pairlens/market-engine/errors'
import { bybit } from '@pairlens/fast-exchange-connectors/bybit'
import { bybitFutures } from '@pairlens/fast-exchange-connectors/bybit-futures'
import { isEuropean } from '@pairlens/fast-exchange-connectors/core/europe'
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

const ICON_URL = '/posters/bybit-market-connector.png'
const HEADER_IMAGE =
  'https://cdn.prod.website-files.com/67ed326db9d26b1dc1df7929/680180233aeb270c28777c41_67b3e61a44517e3aa323445d_bybit%2520supported%2520and%2520restricted%2520countries.webp'

const TIMEFRAMES: Array<Timeframe> = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '1d',
  '1w',
  '1M',
]

/** What most contracts take at most. A few take more, and many less. */
export const BYBIT_FUTURES_MAX_LEVERAGE = 100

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

export const BYBIT_ADAPTER_INFO: MarketAdapterInfo = {
  ...ADAPTER_INFO,
  marketId: 'bybit',
  displayName: 'ByBit',
  assetClasses: ['crypto-spot'],
  // A market order for coins takes neither a stop nor a target along.
  exitsOnOrder: 'limit',
}

export const BYBIT_FUTURES_ADAPTER_INFO: MarketAdapterInfo = {
  ...ADAPTER_INFO,
  marketId: 'bybit-futures',
  displayName: 'ByBit Futures',
  assetClasses: ['crypto-perp'],
  exitsOnOrder: true,
  maxLeverage: BYBIT_FUTURES_MAX_LEVERAGE,
}

export const bybitMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'bybit-market-connector',
    name: 'ByBit Market Connector',
    displayName: 'ByBit',
    marketId: 'bybit',
    icon: ICON_URL,
    abbr: 'BB',
    triggerOrders: true,
    exitsOnOrder: 'limit',
    tickerSnapshot: true,
    trades: true,
    headerImage: HEADER_IMAGE,
  })

export const bybitFuturesMarketConnectorManifest: PluginManifest =
  createCexFuturesConnectorManifest({
    id: 'bybit-futures-market-connector',
    name: 'ByBit Futures Market Connector',
    displayName: 'ByBit Futures',
    marketId: 'bybit-futures',
    icon: ICON_URL,
    abbr: 'BBF',
    timeframes: TIMEFRAMES,
    maxLeverage: BYBIT_FUTURES_MAX_LEVERAGE,
    triggerOrders: true,
    exitsOnOrder: true,
    // One key for both, so nobody has to type it twice.
    credentialAlias: 'bybit',
    headerImage: HEADER_IMAGE,
  })

/** Why ByBit may not know a key that is a good one, somewhere. */
const whereKeysAreFrom: Connector['aboutKey'] = (words, { mode, country }) => {
  if (mode === 'paper') {
    return `${words}. ByBit's practice keys are made at testnet.bybit.com, which has accounts of its own`
  }
  return isEuropean(country)
    ? `${words}. In your country Pairlens trades with ByBit EU, so the key has to be made at bybit.eu`
    : words
}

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

const notInTheUs =
  (name: string) =>
  (country: string): void => {
    if (country.toUpperCase() === 'US') {
      throw new GeoRestrictedError(name, country)
    }
  }

export const bybitConnector: Connector = {
  ...COMMON,
  file: bybit,
  kind: 'spot',
  marketId: 'bybit',
  geoCheck: notInTheUs(bybit.name),
}

export const bybitFuturesConnector: Connector = {
  ...COMMON,
  file: bybitFutures,
  kind: 'perp',
  marketId: 'bybit-futures',
  sameMoneyAsSpot: true,
  geoCheck: notInTheUs(bybitFutures.name),
  accountGeoCheck: ({ mode, country }) => {
    if (mode === 'live' && isEuropean(country)) {
      throw new GeoRestrictedError(bybitFutures.name, country)
    }
  },
}

export const createBybitMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(bybitConnector, manifest, options)

export const createBybitFuturesMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance =>
  createConnectorPlugin(bybitFuturesConnector, manifest, options)
