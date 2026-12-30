// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * KuCoin, spot and perpetual futures: two connectors on one key.
 *
 * What KuCoin says and means is in
 * `packages/exchange-connectors/src/exchanges/kucoin.ts` and the files next to
 * it. Here is what Pairlens wants to know about it.
 *
 * There is nowhere to practise, so a paper order goes to KuCoin to be looked
 * over, and is never carried out. It does that for its classic accounts only.
 * Whether a key opens one of those or a unified one, the library finds out.
 *
 * In Europe KuCoin is another company, KuCoin EU, with keys of its own and
 * without futures. The prices are those of the big one for everybody.
 */

import { isEuropean } from '@pairlens/fast-exchange-connectors/core/europe'
import { kucoin } from '@pairlens/fast-exchange-connectors/kucoin'
import { kucoinFutures } from '@pairlens/fast-exchange-connectors/kucoin-futures'
import { GeoRestrictedError } from '@pairlens/market-engine/errors'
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

const ICON_URL = '/posters/kucoin-market-connector.png'
const HEADER_IMAGE =
  'https://assets.staticimg.com/cms/media/7feiEEHmJE61RECXMyp8rTcA5Qcsl0zSv6rz9NVjg.png'

export const KUCOIN_FUTURES_TIMEFRAMES: Array<Timeframe> = [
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
/** Futures have no candles of a month. */
export const KUCOIN_TIMEFRAMES: Array<Timeframe> = [
  ...KUCOIN_FUTURES_TIMEFRAMES,
  '1M',
]

export const KUCOIN_FUTURES_MAX_LEVERAGE = 125

/** What `connect-a-key` screens ask for. */
const ADAPTER_INFO = {
  capabilities: ['read', 'trade'],
  credentialSchema: [
    { key: 'apiKey', label: 'API Key', type: 'text', required: true },
    { key: 'apiSecret', label: 'API Secret', type: 'secret', required: true },
    { key: 'passphrase', label: 'Passphrase', type: 'secret', required: true },
  ],
  iconUrl: ICON_URL,
  triggerOrders: true,
  // It lets no web page read anything.
  requiresDesktop: true,
} satisfies Partial<MarketAdapterInfo>

export const KUCOIN_ADAPTER_INFO: MarketAdapterInfo = {
  ...ADAPTER_INFO,
  marketId: 'kucoin',
  displayName: 'KuCoin',
  assetClasses: ['crypto-spot'],
  supportedTimeframes: KUCOIN_TIMEFRAMES,
}

export const KUCOIN_FUTURES_ADAPTER_INFO: MarketAdapterInfo = {
  ...ADAPTER_INFO,
  marketId: 'kucoin-futures',
  displayName: 'KuCoin Futures',
  assetClasses: ['crypto-perp'],
  supportedTimeframes: KUCOIN_FUTURES_TIMEFRAMES,
  maxLeverage: KUCOIN_FUTURES_MAX_LEVERAGE,
  leverageOnOrder: true,
}

export const kucoinMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'kucoin-market-connector',
    name: 'KuCoin Market Connector',
    displayName: 'KuCoin',
    marketId: 'kucoin',
    icon: ICON_URL,
    abbr: 'KC',
    requiresDesktop: true,
    triggerOrders: true,
    tickerSnapshot: true,
    trades: true,
    headerImage: HEADER_IMAGE,
  })

export const kucoinFuturesMarketConnectorManifest: PluginManifest =
  createCexFuturesConnectorManifest({
    id: 'kucoin-futures-market-connector',
    name: 'KuCoin Futures Market Connector',
    displayName: 'KuCoin Futures',
    marketId: 'kucoin-futures',
    icon: ICON_URL,
    abbr: 'KCF',
    timeframes: KUCOIN_FUTURES_TIMEFRAMES,
    maxLeverage: KUCOIN_FUTURES_MAX_LEVERAGE,
    leverageOnOrder: true,
    requiresDesktop: true,
    triggerOrders: true,
    // One key for both, so nobody has to type it twice.
    credentialAlias: 'kucoin',
    headerImage: HEADER_IMAGE,
  })

const NOT_KNOWN_THERE = /\(400003\)/

/** Why KuCoin may not know a key that is a good one, somewhere. */
const inEurope =
  (why: string): Connector['aboutKey'] =>
  (words, { country }) =>
    NOT_KNOWN_THERE.test(words) && isEuropean(country)
      ? `${words}. ${why}`
      : words

const COMMON = {
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
    { key: 'passphrase', required: true },
  ],
  keyOf: ({ apiKey, apiSecret, passphrase = '' }) => ({
    apiKey: apiKey.trim(),
    secret: apiSecret.trim(),
    passphrase: passphrase.trim(),
  }),
  defaultMode: 'paper',
} satisfies Partial<Connector>

const notInTheUs =
  (name: string) =>
  (country: string): void => {
    if (country.toUpperCase() === 'US') {
      throw new GeoRestrictedError(name, country)
    }
  }

export const kucoinConnector: Connector = {
  ...COMMON,
  file: kucoin,
  kind: 'spot',
  marketId: 'kucoin',
  geoCheck: notInTheUs(kucoin.name),
  aboutKey: inEurope(
    'In your country Pairlens trades with KuCoin EU, so the key has to be made there',
  ),
}

export const kucoinFuturesConnector: Connector = {
  ...COMMON,
  file: kucoinFutures,
  kind: 'perp',
  marketId: 'kucoin-futures',
  geoCheck: notInTheUs(kucoinFutures.name),
  aboutKey: inEurope(
    'KuCoin EU has no futures, so a key made there is for spot only',
  ),
}

export const createKucoinMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(kucoinConnector, manifest, options)

export const createKucoinFuturesMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance =>
  createConnectorPlugin(kucoinFuturesConnector, manifest, options)
