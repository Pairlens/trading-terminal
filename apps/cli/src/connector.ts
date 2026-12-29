// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The market connectors, headless: the plugin system without a browser or
 * React, with one exchange in it.
 */

import { PluginManager } from '@pairlens/plugin-system/manager'
import {
  alpacaMarketConnectorManifest,
  binanceFuturesMarketConnectorManifest,
  binanceMarketConnectorManifest,
  bitfinexMarketConnectorManifest,
  bitgetMarketConnectorManifest,
  bitvavoMarketConnectorManifest,
  bybitFuturesMarketConnectorManifest,
  bybitMarketConnectorManifest,
  coinbaseMarketConnectorManifest,
  createAlpacaMarketConnectorPlugin,
  createBinanceFuturesMarketConnectorPlugin,
  createBinanceMarketConnectorPlugin,
  createBitfinexMarketConnectorPlugin,
  createBitgetMarketConnectorPlugin,
  createBitvavoMarketConnectorPlugin,
  createBybitFuturesMarketConnectorPlugin,
  createBybitMarketConnectorPlugin,
  createCoinbaseMarketConnectorPlugin,
  createCryptocomMarketConnectorPlugin,
  createGateMarketConnectorPlugin,
  createHtxMarketConnectorPlugin,
  createHyperliquidMarketConnectorPlugin,
  createKalshiMarketConnectorPlugin,
  createKrakenFuturesMarketConnectorPlugin,
  createKrakenMarketConnectorPlugin,
  createKucoinFuturesMarketConnectorPlugin,
  createKucoinMarketConnectorPlugin,
  createMexcMarketConnectorPlugin,
  createOkxFuturesMarketConnectorPlugin,
  createOkxMarketConnectorPlugin,
  createPolymarketMarketConnectorPlugin,
  createUpbitMarketConnectorPlugin,
  cryptocomMarketConnectorManifest,
  gateMarketConnectorManifest,
  htxMarketConnectorManifest,
  hyperliquidMarketConnectorManifest,
  kalshiMarketConnectorManifest,
  krakenFuturesMarketConnectorManifest,
  krakenMarketConnectorManifest,
  kucoinFuturesMarketConnectorManifest,
  kucoinMarketConnectorManifest,
  mexcMarketConnectorManifest,
  okxFuturesMarketConnectorManifest,
  okxMarketConnectorManifest,
  polymarketMarketConnectorManifest,
  upbitMarketConnectorManifest,
} from '@pairlens/plugins/all'
import { keyNames } from './keys'
import { CliError } from './output'
import type { PluginManifest } from '@pairlens/plugin-system/types'

const CONNECTORS = [
  {
    manifest: okxMarketConnectorManifest,
    factory: createOkxMarketConnectorPlugin,
  },
  {
    manifest: binanceMarketConnectorManifest,
    factory: createBinanceMarketConnectorPlugin,
  },
  {
    manifest: bybitMarketConnectorManifest,
    factory: createBybitMarketConnectorPlugin,
  },
  {
    manifest: bitvavoMarketConnectorManifest,
    factory: createBitvavoMarketConnectorPlugin,
  },
  {
    manifest: mexcMarketConnectorManifest,
    factory: createMexcMarketConnectorPlugin,
  },
  {
    manifest: kucoinMarketConnectorManifest,
    factory: createKucoinMarketConnectorPlugin,
  },
  {
    manifest: gateMarketConnectorManifest,
    factory: createGateMarketConnectorPlugin,
  },
  {
    manifest: coinbaseMarketConnectorManifest,
    factory: createCoinbaseMarketConnectorPlugin,
  },
  {
    manifest: bitgetMarketConnectorManifest,
    factory: createBitgetMarketConnectorPlugin,
  },
  {
    manifest: krakenMarketConnectorManifest,
    factory: createKrakenMarketConnectorPlugin,
  },
  {
    manifest: htxMarketConnectorManifest,
    factory: createHtxMarketConnectorPlugin,
  },
  {
    manifest: cryptocomMarketConnectorManifest,
    factory: createCryptocomMarketConnectorPlugin,
  },
  {
    manifest: bitfinexMarketConnectorManifest,
    factory: createBitfinexMarketConnectorPlugin,
  },
  {
    manifest: upbitMarketConnectorManifest,
    factory: createUpbitMarketConnectorPlugin,
  },
  {
    manifest: alpacaMarketConnectorManifest,
    factory: createAlpacaMarketConnectorPlugin,
  },
  // Prediction venues. Both are reachable headlessly: bun sends no Origin, so
  // Kalshi's browser-only 403 does not apply here.
  {
    manifest: kalshiMarketConnectorManifest,
    factory: createKalshiMarketConnectorPlugin,
  },
  {
    manifest: polymarketMarketConnectorManifest,
    factory: createPolymarketMarketConnectorPlugin,
  },
  // Perpetual-futures venues. Reachable headlessly for the same reason: the
  // two that refuse a browser do so over CORS, which bun is not subject to.
  {
    manifest: binanceFuturesMarketConnectorManifest,
    factory: createBinanceFuturesMarketConnectorPlugin,
  },
  {
    manifest: bybitFuturesMarketConnectorManifest,
    factory: createBybitFuturesMarketConnectorPlugin,
  },
  {
    manifest: okxFuturesMarketConnectorManifest,
    factory: createOkxFuturesMarketConnectorPlugin,
  },
  {
    manifest: kucoinFuturesMarketConnectorManifest,
    factory: createKucoinFuturesMarketConnectorPlugin,
  },
  {
    manifest: krakenFuturesMarketConnectorManifest,
    factory: createKrakenFuturesMarketConnectorPlugin,
  },
  {
    manifest: hyperliquidMarketConnectorManifest,
    factory: createHyperliquidMarketConnectorPlugin,
  },
]

/** The id a connector serves its market under, e.g. `kraken-futures`. */
function marketOf(manifest: PluginManifest): string {
  const candles = manifest.capabilities.find(
    (candidate) => candidate.id === 'market-data:candles',
  )
  return candles?.markets[0] ?? manifest.id.replace('-market-connector', '')
}

export function getAvailableMarkets(): Array<string> {
  return CONNECTORS.map(({ manifest }) => marketOf(manifest))
}

const KINDS: Record<string, MarketFacts['kind']> = {
  'crypto-spot': 'spot',
  'crypto-perp': 'futures',
  stocks: 'stocks',
  prediction: 'predictions',
}

/** Exchanges without a demo account or an order check. */
const NO_PAPER = new Set([
  'bitfinex',
  'bitvavo',
  'htx',
  'kucoin-futures',
  'mexc',
  'polymarket',
  'upbit',
])

export type MarketFacts = {
  market: string
  name: string
  kind: 'spot' | 'futures' | 'stocks' | 'predictions'
  /** What `order` can do there. A wallet signs for Polymarket, so nothing. */
  orders: Array<'paper' | 'live'>
  /** The environment variables an account there is read from. */
  keys: Array<string>
  /** True where prices need an account too. */
  dataNeedsKeys: boolean
}

function connectorFor(market: string) {
  const found = CONNECTORS.find(({ manifest }) => marketOf(manifest) === market)
  if (found) return found
  throw new CliError(
    'usage',
    `There is no market "${market}". Choose from ${getAvailableMarkets().join(', ')}.`,
  )
}

export function factsOf(market: string): MarketFacts {
  const { manifest } = connectorFor(market)
  const facts: Record<string, unknown> = manifest.metadata ?? {}
  const wallet = facts['walletChain'] !== undefined
  return {
    market,
    name: manifest.name.replace(' Market Connector', ''),
    kind: KINDS[String(facts['assetClass'])],
    orders: wallet ? [] : NO_PAPER.has(market) ? ['live'] : ['paper', 'live'],
    keys: wallet ? [] : keyNames(market, aliasOf(market)),
    dataNeedsKeys: facts['credentialedMarketData'] === true,
  }
}

/** The spot exchange whose key also opens this one, if there is one. */
export function aliasOf(market: string): string | undefined {
  const alias: unknown =
    connectorFor(market).manifest.metadata?.['credentialAlias']
  return typeof alias === 'string' ? alias : undefined
}

/**
 * One exchange, ready to be asked. Only that one: with all of them switched
 * on, another could answer for the exchange that was named.
 */
export async function createConnector(
  market: string,
  country: string,
  account: Record<string, string> = {},
): Promise<PluginManager> {
  const { manifest, factory } = connectorFor(market)
  const manager = new PluginManager({ country: () => country })
  await manager.installPlugin(manifest, factory)
  await manager.activatePlugin(manifest.id, account)
  return manager
}
