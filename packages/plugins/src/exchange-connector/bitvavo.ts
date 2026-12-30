// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Bitvavo, for coins.
 *
 * What Bitvavo says and means is in
 * `packages/exchange-connectors/src/exchanges/bitvavo.ts` and the files next to
 * it. Here is what Pairlens wants to know about it.
 *
 * It works in a web page, accounts included. It has nowhere to practise, and
 * looks no order over either, so there is no paper account.
 *
 * Its prices are for everybody. In which countries it takes no orders is in
 * `venue-countries.ts`, like for every exchange.
 */

import { bitvavo } from '@pairlens/fast-exchange-connectors/bitvavo'
import { createCexConnectorManifest } from '../cex-connector'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/bitvavo-market-connector.png'

export const BITVAVO_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'bitvavo',
  displayName: 'Bitvavo',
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

export const bitvavoMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'bitvavo-market-connector',
    name: 'Bitvavo Market Connector',
    displayName: 'Bitvavo',
    marketId: 'bitvavo',
    icon: ICON_URL,
    abbr: 'BV',
    tickerSnapshot: true,
    triggerOrders: true,
    headerImage:
      'https://images.unsplash.com/photo-1512470876302-972faa2aa9a4?w=600&q=80',
    trades: true,
  })

/** What to do about it, by the number that Bitvavo puts on what went wrong. */
const ABOUT_KEYS: Array<[code: number, what: string]> = [
  [304, 'The clock of this computer is off. Let it set itself, and try again'],
  [305, 'Look on the page with your API keys at Bitvavo whether it is active'],
  [306, 'Bitvavo sent an email to confirm it when the key was made'],
  [
    307,
    "The key is tied to other IP addresses. Add the one you are at, on Bitvavo's page for API keys",
  ],
  [309, 'The secret does not belong to this key. Bitvavo shows it once'],
  [311, 'The key needs the permission "View access"'],
]

const whatToDo: Connector['aboutKey'] = (words) => {
  const found = ABOUT_KEYS.find(([code]) => words.includes(`(${code})`))
  return found ? `${words}. ${found[1]}` : words
}

export const bitvavoConnector: Connector = {
  file: bitvavo,
  kind: 'spot',
  marketId: 'bitvavo',
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
  ],
  keyOf: ({ apiKey, apiSecret }) => ({
    apiKey: apiKey.trim(),
    secret: apiSecret.trim(),
  }),
  aboutKey: whatToDo,
  defaultMode: 'live',
}

export const createBitvavoMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(bitvavoConnector, manifest, options)
