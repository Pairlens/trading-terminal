// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Coinbase, for coins.
 *
 * What Coinbase says and means is in
 * `packages/exchange-connectors/src/exchanges/coinbase.ts` and the file of its
 * accounts next to it. Here is what Pairlens wants to know about it.
 *
 * Its prices come from an address that answers web pages too, which the one we
 * used before never did. Its accounts still answer the desktop app only. There
 * is nowhere to practise, so a paper order goes to Coinbase to be looked over,
 * and is never carried out.
 */

import { coinbase } from '@pairlens/fast-exchange-connectors/coinbase'
import { createCexConnectorManifest } from '../cex-connector'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/coinbase-market-connector.png'

export const COINBASE_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'coinbase',
  displayName: 'Coinbase',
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
    '6h',
    '1d',
    '1w',
  ],
  iconUrl: ICON_URL,
  triggerOrders: true,
  triggerNeedsLimitPrice: true,
  brackets: true,
}

export const coinbaseMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'coinbase-market-connector',
    name: 'Coinbase Market Connector',
    displayName: 'Coinbase',
    description:
      'Direct market data and trading via Coinbase Advanced Trade APIs',
    marketId: 'coinbase',
    icon: ICON_URL,
    abbr: 'CB',
    tickerSnapshot: true,
    trades: true,
    triggerOrders: true,
    // The only one of them without a stop at market.
    triggerNeedsLimitPrice: true,
    // A stop and a target for the same coins, as one order.
    brackets: true,
    headerImage:
      'https://images.unsplash.com/photo-1621761191319-c6fb62004040?w=600&q=80',
  })

const NOT_KNOWN_THERE = /unauthori[sz]ed|authentication failure/i

/** It says no more than "Unauthorized", whatever is wrong with a key. */
const whereKeysAreFrom: Connector['aboutKey'] = (words) =>
  NOT_KNOWN_THERE.test(words)
    ? `${words}. Keys are made at portal.cdp.coinbase.com, under Secret API keys. The long name or number of the key goes in the first field and its secret in the second`
    : words

export const coinbaseConnector: Connector = {
  file: coinbase,
  kind: 'spot',
  marketId: 'coinbase',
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

export const createCoinbaseMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(coinbaseConnector, manifest, options)
