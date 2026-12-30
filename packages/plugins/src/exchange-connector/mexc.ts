// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * MEXC, for coins.
 *
 * What MEXC says and means is in
 * `packages/exchange-connectors/src/exchanges/mexc.ts` and the files next to it.
 * Here is what Pairlens wants to know about it.
 *
 * It answers no web page, not even with a price, so all of it is for the
 * desktop app. It has nowhere to practise either: on paper it is handed the
 * order to look it over, and places nothing.
 *
 * It says who bought and who sold, and that is wrong half of the time, so there
 * is no `market-data:trades` here. It takes no stop and no target from a
 * program.
 */

import { mexc } from '@pairlens/fast-exchange-connectors/mexc'
import { createCexConnectorManifest } from '../cex-connector'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/mexc-market-connector.png'

export const MEXC_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'mexc',
  displayName: 'MEXC',
  assetClasses: ['crypto-spot'],
  capabilities: ['read', 'trade'],
  requiresDesktop: true,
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
    '1w',
    '1M',
  ],
  iconUrl: ICON_URL,
}

export const mexcMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'mexc-market-connector',
    name: 'MEXC Market Connector',
    displayName: 'MEXC',
    marketId: 'mexc',
    icon: ICON_URL,
    abbr: 'MX',
    requiresDesktop: true,
    tickerSnapshot: true,
    headerImage:
      'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=600&q=80',
  })

/** 10072 and "api key required". The others say what is wrong by themselves. */
const NOT_KNOWN_THERE = /\(10072\)|\(602\)|api key/i
const ELSEWHERE = /\(700006\)/

const whatIsWrong: Connector['aboutKey'] = (words) => {
  if (ELSEWHERE.test(words)) {
    return `${words}. The key is tied to another IP address. Add the one you are at, on MEXC's page for API keys`
  }
  return NOT_KNOWN_THERE.test(words)
    ? `${words}. Keys are made at mexc.com, under API Management, and one without an IP address ends after 90 days`
    : words
}

export const mexcConnector: Connector = {
  file: mexc,
  kind: 'spot',
  marketId: 'mexc',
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

export const createMexcMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(mexcConnector, manifest, options)
