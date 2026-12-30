// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Upbit, for coins.
 *
 * What Upbit says and means is in `src/exchanges/upbit.ts` of our exchange
 * library and the files next to it. Here is what Pairlens wants to know about
 * it.
 *
 * It runs an exchange of its own in Singapore, Indonesia and Thailand, with
 * other pairs and other keys. The country somebody declared says which one it
 * is, for prices and orders alike, and everybody else gets Indonesia. The big
 * one in Korea is not here.
 *
 * It answers web pages, accounts included. It has nowhere to practise: on paper
 * it is handed the order to look it over, and places nothing. It takes no stop
 * and no target from a program.
 */

import { upbit } from '@pairlens/fast-exchange-connectors/upbit'
import { createCexConnectorManifest } from '../cex-connector'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Connector, ConnectorOptions } from './connector'

/** Which of its three exchanges a country gets. */
export { upbitHost } from '@pairlens/fast-exchange-connectors/upbit-hosts'

const ICON_URL = '/posters/upbit-market-connector.png'

export const UPBIT_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'upbit',
  displayName: 'Upbit',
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
}

export const upbitMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'upbit-market-connector',
    name: 'Upbit Market Connector',
    displayName: 'Upbit Global',
    marketId: 'upbit',
    icon: ICON_URL,
    abbr: 'UPB',
    tickerSnapshot: true,
    headerImage:
      'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=600&q=80',
    trades: true,
  })

const NOT_KNOWN_THERE = /\(invalid_access_key\)/
const WRONG_SECRET = /\(jwt_verification\)/
const ELSEWHERE = /\(no_authorization_ip\)/

const whatIsWrong: Connector['aboutKey'] = (words) => {
  if (NOT_KNOWN_THERE.test(words)) {
    return `${words}. Upbit has an exchange of its own in Singapore, Indonesia and Thailand, and a key works at the one it was made at. Pairlens goes by the country you set, and everywhere else uses the one in Indonesia`
  }
  if (WRONG_SECRET.test(words)) {
    return `${words}. The secret does not belong to this key. Upbit shows it once, when the key is made`
  }
  return ELSEWHERE.test(words)
    ? `${words}. The key is tied to another IP address. Add the one you are at, on Upbit's page for API keys`
    : words
}

export const upbitConnector: Connector = {
  file: upbit,
  kind: 'spot',
  marketId: 'upbit',
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
  ],
  keyOf: ({ apiKey, apiSecret }) => ({
    apiKey: apiKey.trim(),
    secret: apiSecret.trim(),
  }),
  aboutKey: whatIsWrong,
  defaultMode: 'paper',
}

export const createUpbitMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(upbitConnector, manifest, options)
