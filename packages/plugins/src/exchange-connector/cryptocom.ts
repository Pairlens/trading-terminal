// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The Crypto.com Exchange, for coins. Not the app with the card, which has
 * accounts of its own.
 *
 * What Crypto.com says and means is in
 * `packages/exchange-connectors/src/exchanges/cryptocom.ts` and the files next
 * to it. Here is what Pairlens wants to know about it.
 *
 * It works in a web page too. Paper is its UAT sandbox, which it opens for
 * companies it invites and for nobody else.
 */

import { cryptocom } from '@pairlens/fast-exchange-connectors/cryptocom'
import { createCexConnectorManifest } from '../cex-connector'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/cryptocom-market-connector.png'

export const CRYPTOCOM_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'cryptocom',
  displayName: 'Crypto.com',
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

export const cryptocomMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'cryptocom-market-connector',
    name: 'Crypto.com Market Connector',
    displayName: 'Crypto.com',
    marketId: 'cryptocom',
    icon: ICON_URL,
    abbr: 'CDC',
    tickerSnapshot: true,
    triggerOrders: true,
    headerImage:
      'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=600&q=80',
    trades: true,
  })

const NOT_KNOWN_THERE = /does not know the key/
const FROM_ELSEWHERE = /only works from the internet addresses/

const whereKeysAreFrom: Connector['aboutKey'] = (words, { mode }) => {
  if (FROM_ELSEWHERE.test(words)) {
    return `${words}. Add the address of this computer to the key at crypto.com/exchange`
  }
  if (!NOT_KNOWN_THERE.test(words)) return words
  return mode === 'paper'
    ? `${words}. Practising takes a key of its sandbox, which Crypto.com opens for companies it invites`
    : `${words}. It takes a key made at crypto.com/exchange, not in the Crypto.com app`
}

export const cryptocomConnector: Connector = {
  file: cryptocom,
  kind: 'spot',
  marketId: 'cryptocom',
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

export const createCryptocomMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance =>
  createConnectorPlugin(cryptocomConnector, manifest, options)
