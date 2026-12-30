// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Bitfinex, for coins.
 *
 * What Bitfinex says and means is in
 * `packages/exchange-connectors/src/exchanges/bitfinex.ts` and the files next
 * to it. Here is what Pairlens wants to know about it.
 *
 * It lets no web page read anything over REST, prices included, so all of it
 * takes the desktop app. Paper is a sub-account of the kind it calls paper
 * trading, with keys, money and prices of its own.
 */

import { bitfinex } from '@pairlens/fast-exchange-connectors/bitfinex'
import { createCexConnectorManifest } from '../cex-connector'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/bitfinex-market-connector.png'

export const BITFINEX_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'bitfinex',
  displayName: 'Bitfinex',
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
  requiresDesktop: true,
}

export const bitfinexMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'bitfinex-market-connector',
    name: 'Bitfinex Market Connector',
    displayName: 'Bitfinex',
    marketId: 'bitfinex',
    icon: ICON_URL,
    abbr: 'BFX',
    tickerSnapshot: true,
    triggerOrders: true,
    headerImage:
      'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=600&q=80',
    trades: true,
    requiresDesktop: true,
  })

/** It says the same to a key it never heard of and to a wrong secret. */
const NOT_KNOWN_THERE = /digest invalid|apikey: invalid/

const whereKeysAreFrom: Connector['aboutKey'] = (words, { mode }) => {
  if (!NOT_KNOWN_THERE.test(words)) return words
  return mode === 'paper'
    ? `${words}. Practising takes a key of its own: make a paper trading sub-account at Bitfinex, and an API key inside it`
    : `${words}. Check that the key and its secret are whole, and that the key still exists at setting.bitfinex.com/api`
}

export const bitfinexConnector: Connector = {
  file: bitfinex,
  kind: 'spot',
  marketId: 'bitfinex',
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

export const createBitfinexMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(bitfinexConnector, manifest, options)
