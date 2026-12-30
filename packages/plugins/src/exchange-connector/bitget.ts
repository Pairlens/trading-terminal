// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Bitget, for coins.
 *
 * What Bitget says and means is in
 * `packages/exchange-connectors/src/exchanges/bitget.ts` and the files next to
 * it. Here is what Pairlens wants to know about it.
 *
 * It lets a web page read its prices, and none into an account. It has a demo
 * mode with keys and money of its own, and that is what paper is.
 *
 * Bitget EU is an exchange of its own, with other keys. This one is the big one,
 * for everybody else.
 */

import { bitget } from '@pairlens/fast-exchange-connectors/bitget'
import { createCexConnectorManifest } from '../cex-connector'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/bitget-market-connector.png'

export const BITGET_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'bitget',
  displayName: 'Bitget',
  assetClasses: ['crypto-spot'],
  capabilities: ['read', 'trade'],
  credentialSchema: [
    { key: 'apiKey', label: 'API Key', type: 'text', required: true },
    { key: 'apiSecret', label: 'API Secret', type: 'secret', required: true },
    { key: 'passphrase', label: 'Passphrase', type: 'secret', required: true },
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
    '3d',
    '1w',
    '1M',
  ],
  iconUrl: ICON_URL,
  triggerOrders: true,
}

export const bitgetMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'bitget-market-connector',
    name: 'Bitget Market Connector',
    displayName: 'Bitget',
    marketId: 'bitget',
    icon: ICON_URL,
    abbr: 'BG',
    tickerSnapshot: true,
    triggerOrders: true,
    headerImage:
      'https://images.unsplash.com/photo-1639322537228-f710d846310a?w=600&q=80',
    trades: true,
  })

/** Its numbers for a key it never heard of, or one that is for the other mode. */
const NOT_KNOWN_THERE = /\((30011|40006|40037|40099)\)/
const WRONG_PASSPHRASE = /\((30012|40012|40036)\)/

const whereKeysAreFrom: Connector['aboutKey'] = (words, { mode }) => {
  if (WRONG_PASSPHRASE.test(words)) {
    return `${words}. The passphrase is the one you made up for this key, and not the password of your account`
  }
  if (!NOT_KNOWN_THERE.test(words)) return words
  return mode === 'paper'
    ? `${words}. Practising takes a key of its own: switch to Demo mode at Bitget and make a Demo API key there`
    : `${words}. It takes a key made at bitget.com outside Demo mode. Bitget EU is an exchange of its own, and its keys do not work here`
}

export const bitgetConnector: Connector = {
  file: bitget,
  kind: 'spot',
  marketId: 'bitget',
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
    { key: 'passphrase', required: true },
  ],
  keyOf: ({ apiKey, apiSecret, passphrase }) => ({
    apiKey: apiKey.trim(),
    secret: apiSecret.trim(),
    // May begin or end with a space for all we know.
    passphrase,
  }),
  aboutKey: whereKeysAreFrom,
  defaultMode: 'paper',
}

export const createBitgetMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(bitgetConnector, manifest, options)
