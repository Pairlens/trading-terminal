// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Hyperliquid: perpetual futures on a chain of their own, settled in USDC.
 *
 * The first exchange on our own library, so what it says and means is in
 * `packages/exchange-connectors/src/exchanges/hyperliquid.ts`. Here is what
 * Pairlens wants to know about it.
 *
 * Its host lets any web page read it, so it works in a browser and on a phone.
 */

import { GeoRestrictedError } from '@pairlens/market-engine/errors'
import { hyperliquid } from '@pairlens/fast-exchange-connectors/hyperliquid'
import { createCexFuturesConnectorManifest } from '../ccxt-futures-connector/manifest'
import { createConnectorPlugin } from './connector'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { Timeframe } from '@pairlens/shared/types'
import type { Connector, ConnectorOptions } from './connector'

/** Without the month: Hyperliquid's are blocks of 30 days, counted from 1970. */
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
]

/** Of BTC. Every contract has its own, most of them far lower. */
export const HYPERLIQUID_MAX_LEVERAGE = 40

export const hyperliquidMarketConnectorManifest: PluginManifest =
  createCexFuturesConnectorManifest({
    id: 'hyperliquid-market-connector',
    name: 'Hyperliquid Market Connector',
    displayName: 'Hyperliquid',
    marketId: 'hyperliquid',
    icon: '/posters/hyperliquid-market-connector.png',
    abbr: 'HL',
    timeframes: TIMEFRAMES,
    maxLeverage: HYPERLIQUID_MAX_LEVERAGE,
    triggerOrders: true,
    exitsOnOrder: true,
  })

export const hyperliquidConnector: Connector = {
  file: hyperliquid,
  kind: 'perp',
  marketId: 'hyperliquid',
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
  ],
  keyOf: ({ apiKey, apiSecret }) => ({
    address: apiKey.trim(),
    privateKey: apiSecret.trim(),
  }),
  aboutKey: (words) =>
    `${words}. Make a new API wallet on Hyperliquid and connect it here. One lasts 180 days at most`,
  defaultMode: 'paper',
  tradeGeoCheck: (slot) => {
    // Its API would take the order. Its terms do not let somebody there trade.
    if (slot.country.toUpperCase() === 'US') {
      throw new GeoRestrictedError('Hyperliquid', slot.country)
    }
  },
}

export const createHyperliquidMarketConnectorPlugin = (
  manifest: PluginManifest,
  options?: ConnectorOptions,
): PluginInstance =>
  createConnectorPlugin(hyperliquidConnector, manifest, options)
