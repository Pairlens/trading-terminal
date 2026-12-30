// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Gate, for coins.
 *
 * What Gate says and means is in
 * `packages/exchange-connectors/src/exchanges/gate.ts` and the files next to it.
 * Here is what Pairlens wants to know about it.
 *
 * It lets a web page read its prices, and none into an account. It has a test
 * network with prices and keys of its own, and that is what paper is.
 *
 * Gate EU and Gate US are exchanges of their own, with other pairs, other books
 * and other keys. This one is the big one, for everybody.
 */

import { gate } from '@pairlens/fast-exchange-connectors/gate'
import { createCexConnectorManifest } from '../cex-connector'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/gate-market-connector.png'

export const GATE_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'gate',
  displayName: 'Gate.io',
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
  triggerNeedsLimitPrice: 'buy',
}

export const gateMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'gate-market-connector',
    name: 'Gate.io Market Connector',
    displayName: 'Gate.io',
    marketId: 'gate',
    icon: ICON_URL,
    abbr: 'GT',
    tickerSnapshot: true,
    triggerOrders: true,
    // It sells at market when a trigger goes off, and buys only at a limit.
    triggerNeedsLimitPrice: 'buy',
    headerImage:
      'https://images.unsplash.com/photo-1642790106117-e829e14a795f?w=600&q=80',
    trades: true,
  })

const NOT_KNOWN_THERE = /INVALID_KEY/

/** It says "Invalid key provided" to a good one that is for another place. */
const whereKeysAreFrom: Connector['aboutKey'] = (words, { mode }) =>
  !NOT_KNOWN_THERE.test(words)
    ? words
    : mode === 'paper'
      ? `${words}. Practising takes a key of its own: make an API v4 key at Gate and choose Testnet as its account`
      : `${words}. It takes an API v4 key made at gate.com. Gate EU, Gate US and Gate's Testnet are apart from it, and their keys do not work here`

export const gateConnector: Connector = {
  file: gate,
  kind: 'spot',
  marketId: 'gate',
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

export const createGateMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(gateConnector, manifest, options)
