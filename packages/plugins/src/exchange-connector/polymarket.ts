// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Polymarket, where people bet on questions with a wallet of their own.
 *
 * What Polymarket says and means is in
 * `packages/exchange-connectors/src/exchanges/polymarket.ts` and the files next
 * to it. Here is what Pairlens wants to know about it.
 *
 * There is no key to type in: an Ethereum wallet signs everything, and the one
 * connected in Pairlens is found at Polymarket by its address. There is nowhere
 * to practise either.
 *
 * It lets web pages in, accounts too, so it works everywhere. In which countries
 * it takes no orders is in `venue-countries.ts`, like for every exchange.
 */

import { polymarket } from '@pairlens/fast-exchange-connectors/polymarket'
import { GeoRestrictedError } from '@pairlens/market-engine/errors'
import { createPredictionConnectorManifest } from '../prediction-connector/manifest'
import { createConnectorPlugin } from './connector'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Timeframe } from '@pairlens/shared/types'
import type { Connector, ConnectorOptions } from './connector'

// Out of our own files: polymarket.com hands its pictures to nobody else.
const ICON_URL = '/posters/polymarket-market-connector.png'

const TIMEFRAMES: Array<Timeframe> = ['1m', '5m', '1h', '1d']

const HOUR_MS = 3_600_000

export const POLYMARKET_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'polymarket',
  displayName: 'Polymarket',
  assetClasses: ['prediction'],
  capabilities: ['read', 'trade'],
  // A wallet is connected in another way than a key is.
  credentialSchema: [],
  supportedTimeframes: TIMEFRAMES,
  iconUrl: ICON_URL,
  // Its accounts are on Polygon, and the wallets that own them are Ethereum's.
  walletChain: 'ethereum',
  triggerOrders: false,
}

export const polymarketMarketConnectorManifest: PluginManifest =
  createPredictionConnectorManifest({
    id: 'polymarket-market-connector',
    name: 'Polymarket Market Connector',
    displayName: 'Polymarket',
    description: 'Event contracts on the Polymarket CLOB, settled in USDC',
    marketId: 'polymarket',
    icon: ICON_URL,
    abbr: 'PM',
    timeframes: TIMEFRAMES,
    walletChain: 'ethereum',
    marketOrders: 'native',
  })

/** What Polymarket calls each coin in the names of its windows. */
const COINS = { BTC: 'btc', ETH: 'eth', SOL: 'solana', XRP: 'xrp' }
const WINDOWS = [
  ['hourly', HOUR_MS],
  ['daily', 24 * HOUR_MS],
] as const

export const polymarketConnector: Connector = {
  file: polymarket,
  kind: 'outcome',
  marketId: 'polymarket',
  collateral: 'USDC',
  hasNumbersOnly: true,
  /**
   * They are settled on an average in dollars, so the pair next to them is in
   * dollars too: over sixty windows on 23 December 2026, Kraken's prices were
   * within 0.1 basis points of it and those in USDT 12 above.
   *
   * What it was at the start is said some two minutes into the window. Until
   * then the candle that opens there comes close.
   */
  upDown: Object.entries(COINS).flatMap(([asset, coin]) =>
    WINDOWS.map(([horizon, windowMs]) => ({
      asset,
      spotPair: `${asset}-USD`,
      horizon,
      settlementSource: `Chainlink ${asset}/USD 60s TWAP`,
      series: `${coin}-up-or-down-${horizon}`,
      windowMs,
      opensWithCandle: '1h',
    })),
  ),
  isWallet: true,
  credentialKeys: [],
  keyOf: ({ privateKey }) => ({ privateKey }),
  // The library says what to do about each of them.
  aboutKey: (words) => words,
  defaultMode: 'live',
  tradeGeoCheck: ({ country }) => {
    // Its API may take the order. Its terms do not let somebody there trade.
    if (country.toUpperCase() === 'US') {
      throw new GeoRestrictedError('Polymarket', country)
    }
  },
}

export const createPolymarketMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance =>
  createConnectorPlugin(polymarketConnector, manifest, options)
