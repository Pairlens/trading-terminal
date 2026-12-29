// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * OKX, spot and perpetual futures: two connectors on one key.
 *
 * What OKX says and means is in
 * `packages/exchange-connectors/src/exchanges/okx.ts`. Here is what Pairlens
 * wants to know about it.
 *
 * It is three companies, and a key is known at one of them. The country somebody
 * lives in is only a guess at which, so the account's card asks (`entity`), and
 * that answer wins. The European and the American one let no web page read what
 * they answer to a key, so an account there needs the desktop app. Prices are
 * the same at all three and come from the one that anybody may read.
 *
 * Its perpetuals are settled in USDT, or in dollars, and a European account trades
 * the ones in dollars alone. All of them are listed for everybody: OKX says who
 * may trade what when an order arrives.
 */

import { okx } from '@pairlens/fast-exchange-connectors/okx'
import { createCexConnectorManifest } from '../cex-connector'
import { createCexFuturesConnectorManifest } from '../ccxt-futures-connector/manifest'
import {
  okxHost,
  resolveOkxTradingCountry,
} from '../ccxt-connector/venues/okx-regions'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Timeframe } from '@pairlens/shared/types'
import type { AccountRules } from './accounts'
import type { Connector, ConnectorOptions } from './connector'

const ICON_URL = '/posters/okx-market-connector.png'
const HEADER_IMAGE =
  'https://s.yimg.com/ny/api/res/1.2/YcL1Jo0JCQlMJdZnj6SkYg--/YXBwaWQ9aGlnaGxhbmRlcjt3PTk2MDtoPTY0MTtjZj13ZWJw/https://media.zenfs.com/en/reuters-finance.com/852f3f6259d5f775f388a1786a9f4a17'

const TIMEFRAMES: Array<Timeframe> = [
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
]

/** Of BTC. Most contracts take less. */
export const OKX_FUTURES_MAX_LEVERAGE = 100

/**
 * "Attaching TP/SL is neither supported for market buy with tgtCcy is base_ccy",
 * says its manual. So after a purchase in coins Pairlens places the two itself,
 * as one order.
 */
const EXITS_ON_SPOT = 'limit-or-money'

/** What `connect-a-key` screens ask for. */
const ADAPTER_INFO = {
  capabilities: ['read', 'trade'],
  credentialSchema: [
    { key: 'apiKey', label: 'API Key', type: 'text', required: true },
    { key: 'apiSecret', label: 'API Secret', type: 'secret', required: true },
    { key: 'passphrase', label: 'Passphrase', type: 'secret', required: true },
  ],
  supportedTimeframes: TIMEFRAMES,
  iconUrl: ICON_URL,
  triggerOrders: true,
} satisfies Partial<MarketAdapterInfo>

export const OKX_ADAPTER_INFO: MarketAdapterInfo = {
  ...ADAPTER_INFO,
  marketId: 'okx',
  displayName: 'OKX',
  assetClasses: ['crypto-spot'],
  brackets: true,
  exitsOnOrder: EXITS_ON_SPOT,
}

export const OKX_FUTURES_ADAPTER_INFO: MarketAdapterInfo = {
  ...ADAPTER_INFO,
  marketId: 'okx-futures',
  displayName: 'OKX Futures',
  assetClasses: ['crypto-perp'],
  exitsOnOrder: true,
  maxLeverage: OKX_FUTURES_MAX_LEVERAGE,
}

export const okxMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'okx-market-connector',
    name: 'OKX Market Connector',
    displayName: 'OKX',
    marketId: 'okx',
    icon: ICON_URL,
    abbr: 'OKX',
    triggerOrders: true,
    brackets: true,
    exitsOnOrder: EXITS_ON_SPOT,
    tickerSnapshot: true,
    trades: true,
    headerImage: HEADER_IMAGE,
  })

export const okxFuturesMarketConnectorManifest: PluginManifest =
  createCexFuturesConnectorManifest({
    id: 'okx-futures-market-connector',
    name: 'OKX Futures Market Connector',
    displayName: 'OKX Futures',
    marketId: 'okx-futures',
    icon: ICON_URL,
    abbr: 'OKF',
    timeframes: TIMEFRAMES,
    maxLeverage: OKX_FUTURES_MAX_LEVERAGE,
    triggerOrders: true,
    exitsOnOrder: true,
    // One key for everything, so nobody has to type it twice.
    credentialAlias: 'okx',
    headerImage: HEADER_IMAGE,
  })

type Slot = Parameters<AccountRules['aboutKey']>[1]

/** A country of the company that has the account. */
const homeOf = ({ credentials, country }: Slot): string =>
  resolveOkxTradingCountry(credentials['entity'], country)

const COMMON = {
  file: okx,
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
    { key: 'passphrase', required: true },
    // 'global', 'eea' or 'us'. Empty goes by the country.
    { key: 'entity', required: false },
  ],
  keyOf: ({ apiKey, apiSecret, passphrase }) => ({
    apiKey: apiKey.trim(),
    secret: apiSecret.trim(),
    // May begin or end with a space for all we know.
    passphrase,
  }),
  homeOf,
  // Reads like a typing mistake, and is the wrong one of three companies.
  aboutKey: (words, slot) =>
    /\b(50119|60032)\b/.test(words)
      ? `OKX rejected this API key on ${okxHost(homeOf(slot))} (50119: API key doesn't exist). ` +
        `OKX keys only work on the regional entity where the account was created. ` +
        `If this account was registered on a different OKX entity (Global, EEA or US), ` +
        `pick that entity on the account's card under "OKX account entity".`
      : words,
  defaultMode: 'paper',
} satisfies Partial<Connector>

export const okxConnector: Connector = {
  ...COMMON,
  kind: 'spot',
  marketId: 'okx',
}

export const okxFuturesConnector: Connector = {
  ...COMMON,
  kind: 'perp',
  marketId: 'okx-futures',
  name: 'OKX Futures',
  sameMoneyAsSpot: true,
}

export const createOkxMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance => createConnectorPlugin(okxConnector, manifest, options)

export const createOkxFuturesMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance =>
  createConnectorPlugin(okxFuturesConnector, manifest, options)
