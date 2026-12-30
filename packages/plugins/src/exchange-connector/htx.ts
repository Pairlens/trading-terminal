// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * HTX, once called Huobi, for coins.
 *
 * What HTX says and means is in
 * `packages/exchange-connectors/src/exchanges/htx.ts` and the files next to it.
 * Here is what Pairlens wants to know about it.
 *
 * A web page reads its prices and gets into a real account, all but the orders
 * that wait for a price. Those and paper are for the app. Paper is its Demo
 * Trading, which has keys, money and prices of its own.
 */

import { htx } from '@pairlens/fast-exchange-connectors/htx'
import { createCexConnectorManifest } from '../cex-connector'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/htx-market-connector.png'

export const HTX_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'htx',
  displayName: 'HTX',
  assetClasses: ['crypto-spot'],
  capabilities: ['read', 'trade'],
  credentialSchema: [
    { key: 'apiKey', label: 'API Key', type: 'text', required: true },
    { key: 'apiSecret', label: 'API Secret', type: 'secret', required: true },
  ],
  supportedTimeframes: [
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
  ],
  iconUrl: ICON_URL,
  triggerOrders: true,
}

export const htxMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'htx-market-connector',
    name: 'HTX Market Connector',
    displayName: 'HTX (formerly Huobi)',
    marketId: 'htx',
    icon: ICON_URL,
    abbr: 'HTX',
    tickerSnapshot: true,
    triggerOrders: 'desktop',
    headerImage:
      'https://images.unsplash.com/photo-1642790551116-18e150f248e5?w=600&q=80',
    trades: true,
  })

/** Its words for a key it never heard of, one that ended or a wrong secret. */
const NOT_KNOWN_THERE =
  /\((api-signature-[\w-]+|1003|2002|11[13]\d{3}|1118\d\d)\)/

const whereKeysAreFrom: Connector['aboutKey'] = (words, { mode }) => {
  if (!NOT_KNOWN_THERE.test(words)) return words
  return mode === 'paper'
    ? `${words}. Practising takes a key of its own: switch to Demo Trading at HTX and make an API key there`
    : `${words}. It takes a key made at htx.com outside Demo Trading. One without an IP address stops working after 90 days`
}

export const htxConnector: Connector = {
  file: htx,
  kind: 'spot',
  marketId: 'htx',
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
}

export const createHtxMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(htxConnector, manifest, options)
