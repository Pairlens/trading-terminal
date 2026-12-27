// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the live run asks of everything that is not an exchange: the on-chain
 * price sources, the swap routes, the bridge, the memecoin columns and the NFT
 * floors. `drivers.ts` is the same table for the exchanges.
 *
 * None of these has an order book or a price stream to hold against a contract,
 * so each one answers the question the app asks it, and wherever the answer is
 * a price it is compared with what an exchange says the same coin is worth. A
 * source that answers in the wrong unit, for the wrong pool or from last week
 * still answers 200, and only the comparison sees it.
 */

import { validateCandle } from '@pairlens/market-engine/validation'
import { timeframeToMs } from '@pairlens/shared'

import {
  arbitrumDexConnectorManifest,
  baseDexConnectorManifest,
  bscDexConnectorManifest,
  createEvmDexConnectorPlugin,
  ethereumDexConnectorManifest,
  polygonDexConnectorManifest,
} from '../../evm-dex-connector'
import {
  coingeckoNftManifest,
  createCoingeckoNftPlugin,
  createDeribitOptionsProviderPlugin,
  createDexpaprikaDataProviderPlugin,
  createDexscreenerDataProviderPlugin,
  createGeckoterminalDataProviderPlugin,
  createJupiterDexConnectorPlugin,
  createLifiBridgeConnectorPlugin,
  createMemecoinDataProviderPlugin,
  createOkxMarketConnectorPlugin,
  deribitOptionsProviderManifest,
  dexpaprikaDataProviderManifest,
  dexscreenerDataProviderManifest,
  geckoterminalDataProviderManifest,
  jupiterDexConnectorManifest,
  lifiBridgeConnectorManifest,
  memecoinDataProviderManifest,
  okxMarketConnectorManifest,
} from '../../index'
import type { Candle, CandleUpdate } from '@pairlens/market-engine/types'
import type { OptionsSummary } from '@pairlens/shared/instrument-types'
import type { Timeframe } from '@pairlens/shared/types'
import type {
  CapabilityId,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

type MakePlugin = (manifest: PluginManifest) => PluginInstance

export type LiveSource = {
  pluginId: string
  /** What a person would miss without it, as the test's title. */
  name: string
  /** Resolves with what came back, throws with what was wrong. */
  check: () => Promise<string>
}

/** Bundled, talks to the network, and still not in the table: why. */
export const NOT_CHECKED: Record<string, string> = {
  'alpaca-market-connector': 'needs an account',
  'opensea-nft-connector': 'needs a key',
  'coinglass-liquidations': 'needs a key',
  'helius-rpc-provider': 'needs a key',
  'pairlens-intelligence': 'our own server, which has its own check',
}

const HOUR = 60 * 60_000
const TF: Timeframe = '1h'

/** The coin each chain is opened with: the one that pays for its gas or, on
 *  Polygon, the one people trade there. */
const COINS = {
  jupiter: {
    coin: 'SOL',
    pair: 'So11111111111111111111111111111111111111112-USDC',
  },
  ethereum: {
    coin: 'ETH',
    pair: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2-USDC',
  },
  base: {
    coin: 'ETH',
    pair: '0x4200000000000000000000000000000000000006-USDC',
  },
  arbitrum: {
    coin: 'ETH',
    pair: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1-USDC',
  },
  bsc: { coin: 'BNB', pair: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c-USDT' },
  polygon: {
    coin: 'ETH',
    pair: '0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619-USDC',
  },
}
type Chain = keyof typeof COINS

const PUDGY_PENGUINS = '0xbd3531da5cf5857e7cfaa92426877b022e612cf8'

/** How far a pool may sit from the exchange before the answer is wrong. */
const PRICE_TOLERANCE = 0.05

function context(market: string, pair = '') {
  return { pair, market, timeframe: TF, mode: 'paper' as const, country: '' }
}

async function using<T>(
  make: MakePlugin,
  manifest: PluginManifest,
  ask: (plugin: PluginInstance) => Promise<T>,
): Promise<T> {
  const plugin = make(manifest)
  try {
    return await ask(plugin)
  } finally {
    await plugin.destroy?.()
  }
}

function execute<T>(
  make: MakePlugin,
  manifest: PluginManifest,
  capability: CapabilityId,
  market: string,
  params: Record<string, unknown>,
): Promise<T> {
  return using(
    make,
    manifest,
    (plugin) =>
      plugin.execute({
        capability,
        params: { market, ...params },
        context: context(market, String(params['pair'] ?? '')),
      }) as Promise<T>,
  )
}

// ── What an exchange says the coin is worth ──────────────────────────

const references = new Map<string, Promise<number>>()

function referencePrice(coin: string): Promise<number> {
  const known = references.get(coin)
  if (known) return known
  const asked = execute<Array<Candle>>(
    createOkxMarketConnectorPlugin,
    okxMarketConnectorManifest,
    'market-data:history',
    'okx',
    { pair: `${coin}-USDT`, timeframe: '1m', limit: 5 },
  ).then((bars) => {
    const price = bars.at(-1)?.close
    if (!price) throw new Error(`no reference price for ${coin}`)
    return price
  })
  references.set(coin, asked)
  // A failed question is asked again by the next check, not remembered.
  asked.catch(() => references.delete(coin))
  return asked
}

async function near(coin: string, price: number | null | undefined) {
  if (!price || !(price > 0)) {
    throw new Error(`came back without a price for ${coin}`)
  }
  const reference = await referencePrice(coin)
  if (Math.abs(price / reference - 1) > PRICE_TOLERANCE) {
    throw new Error(
      `says ${coin} is worth ${price} while OKX says ${reference}`,
    )
  }
  return `${coin} at ${price.toPrecision(5)}`
}

async function candlesNear(coin: string, candles: Array<Candle> | null) {
  if (!candles || candles.length < 10) {
    throw new Error(`${candles?.length ?? 'no'} bars came back`)
  }
  candles.forEach((candle, i) => {
    const verdict = validateCandle(candle)
    if (!verdict.ok) throw new Error(`bar ${i}: ${verdict.errors.join(', ')}`)
    if (i > 0 && candle.ts <= candles[i - 1].ts) {
      throw new Error(`bar ${i} is not newer than the one before it`)
    }
  })
  const newest = candles[candles.length - 1]
  const age = Date.now() - newest.ts
  // The bar the clock is in, or the one before while the source catches up.
  if (age > 3 * timeframeToMs(TF)) {
    throw new Error(`the newest bar is ${Math.round(age / HOUR)} hours old`)
  }
  return `${candles.length} bars, ${await near(coin, newest.close)}`
}

// ── The questions ────────────────────────────────────────────────────

/** The first screenful of a chart, over the subscription the chart uses. For a
 *  source that has no other way to be asked: a refusal reads as silence here. */
function firstCandles(
  make: MakePlugin,
  manifest: PluginManifest,
  market: string,
  pair: string,
): Promise<Array<Candle>> {
  return using(
    make,
    manifest,
    (plugin) =>
      new Promise<Array<Candle>>((resolve, reject) => {
        const timer = setTimeout(() => {
          stop()
          reject(new Error('no bars within 30 seconds'))
        }, 30_000)
        const stop = plugin.subscribe!(
          {
            capability: 'market-data:candles',
            params: { pair, market, timeframe: TF },
            context: context(market, pair),
          },
          (data) => {
            const update = data as CandleUpdate
            if (update.type !== 'snapshot') return
            clearTimeout(timer)
            stop()
            resolve(update.candles)
          },
        )
      }),
  )
}

type Quote = { executionPrice: number; amountOut: number }

function swap(
  make: MakePlugin,
  manifest: PluginManifest,
  market: Chain,
): LiveSource {
  const { coin, pair } = COINS[market]
  return {
    pluginId: manifest.id,
    name: `${market}: a swap gets a price`,
    check: async () => {
      const quote = await execute<Quote>(
        make,
        manifest,
        'trading:orders',
        market,
        { action: 'quote', pair, side: 'sell', size: '1' },
      )
      return near(coin, quote.executionPrice)
    },
  }
}

type PoolStats = { priceUsd: number | null; reserveUsd: number | null }

function poolStats(
  name: string,
  make: MakePlugin,
  manifest: PluginManifest,
  market: Chain,
): LiveSource {
  const { coin, pair } = COINS[market]
  return {
    pluginId: manifest.id,
    name: `${name}: a pool on ${market} shows its price and size`,
    check: async () => {
      const pool = await execute<PoolStats | null>(
        make,
        manifest,
        'market-data:pool-stats',
        market,
        { pair },
      )
      if (!pool) throw new Error(`knows no pool for ${coin}`)
      if (!pool.reserveUsd) throw new Error('came back without the pool size')
      return near(coin, pool.priceUsd)
    },
  }
}

function chart(
  name: string,
  make: MakePlugin,
  manifest: PluginManifest,
  market: Chain,
): LiveSource {
  const { coin, pair } = COINS[market]
  return {
    pluginId: manifest.id,
    name: `${name}: a chart on ${market} opens`,
    check: async () =>
      candlesNear(
        coin,
        await execute<Array<Candle>>(
          make,
          manifest,
          'market-data:history',
          market,
          { pair, timeframe: TF, limit: 300 },
        ),
      ),
  }
}

type LaunchpadColumn = {
  tokens: Array<{
    address: string
    symbol: string
    marketCapUsd: number | null
  }>
}

/** How far options say a coin may go, held against what the coin costs. */
function options(coin: string): LiveSource {
  return {
    pluginId: deribitOptionsProviderManifest.id,
    name: `deribit: options say how far ${coin} may move`,
    check: async () => {
      const { expiries } = await execute<OptionsSummary>(
        createDeribitOptionsProviderPlugin,
        deribitOptionsProviderManifest,
        'market-data:options',
        'okx',
        { coin },
      )
      const next = expiries.at(0)
      if (!next) throw new Error(`came back without a day for ${coin}`)
      await near(coin, next.underlying)
      if (expiries.some((day) => !(day.expectedMovePct > 0))) {
        throw new Error(`has a day on which ${coin} is not expected to move`)
      }
      return `${coin} may move ${next.expectedMovePct.toFixed(1)}% by ${new Date(next.expiry).toISOString().slice(0, 10)}`
    },
  }
}

function launchpad(action: string): LiveSource {
  return {
    pluginId: memecoinDataProviderManifest.id,
    name: `memecoins: the ${action} column fills`,
    check: async () => {
      const { tokens } = await execute<LaunchpadColumn>(
        createMemecoinDataProviderPlugin,
        memecoinDataProviderManifest,
        'market-data:launchpad',
        'jupiter',
        { action },
      )
      if (tokens.length === 0) throw new Error('the column is empty')
      const priced = tokens.filter((t) => (t.marketCapUsd ?? 0) > 0).length
      if (priced === 0) {
        throw new Error(`${tokens.length} tokens and none has a market cap`)
      }
      return `${tokens.length} tokens, ${priced} with a market cap`
    },
  }
}

const CHAINS = Object.keys(COINS) as Array<Chain>

export const LIVE_SOURCES: Array<LiveSource> = [
  {
    pluginId: jupiterDexConnectorManifest.id,
    name: 'jupiter: a chart opens',
    check: async () =>
      candlesNear(
        COINS.jupiter.coin,
        await firstCandles(
          createJupiterDexConnectorPlugin,
          jupiterDexConnectorManifest,
          'jupiter',
          COINS.jupiter.pair,
        ),
      ),
  },
  // Every chain, because every chain has its own busiest pool, and which of a
  // pool's two coins comes first differs from pool to pool.
  ...CHAINS.flatMap((chain) => [
    chart(
      'geckoterminal',
      createGeckoterminalDataProviderPlugin,
      geckoterminalDataProviderManifest,
      chain,
    ),
    chart(
      'dexpaprika',
      createDexpaprikaDataProviderPlugin,
      dexpaprikaDataProviderManifest,
      chain,
    ),
    poolStats(
      'geckoterminal',
      createGeckoterminalDataProviderPlugin,
      geckoterminalDataProviderManifest,
      chain,
    ),
    poolStats(
      'dexpaprika',
      createDexpaprikaDataProviderPlugin,
      dexpaprikaDataProviderManifest,
      chain,
    ),
    poolStats(
      'dexscreener',
      createDexscreenerDataProviderPlugin,
      dexscreenerDataProviderManifest,
      chain,
    ),
  ]),
  swap(createJupiterDexConnectorPlugin, jupiterDexConnectorManifest, 'jupiter'),
  swap(createEvmDexConnectorPlugin, ethereumDexConnectorManifest, 'ethereum'),
  swap(createEvmDexConnectorPlugin, baseDexConnectorManifest, 'base'),
  swap(createEvmDexConnectorPlugin, arbitrumDexConnectorManifest, 'arbitrum'),
  swap(createEvmDexConnectorPlugin, bscDexConnectorManifest, 'bsc'),
  swap(createEvmDexConnectorPlugin, polygonDexConnectorManifest, 'polygon'),
  {
    pluginId: lifiBridgeConnectorManifest.id,
    name: 'li.fi: moving dollars to another chain gets a price',
    check: async () => {
      const quote = await execute<{ amountOut: number; tool: string }>(
        createLifiBridgeConnectorPlugin,
        lifiBridgeConnectorManifest,
        'market-data:bridge',
        'ethereum',
        {
          fromMarket: 'ethereum',
          toMarket: 'base',
          symbol: 'USDC',
          amount: '100',
        },
      )
      if (!(quote.amountOut > 90 && quote.amountOut <= 101)) {
        throw new Error(`100 USDC would arrive as ${quote.amountOut}`)
      }
      return `100 USDC arrives as ${quote.amountOut} through ${quote.tool}`
    },
  },
  // Bitcoin has a book of its own, and SOL is in the one the others share.
  options('BTC'),
  options('SOL'),
  launchpad('new'),
  launchpad('graduating'),
  launchpad('graduated'),
  launchpad('legendary'),
  {
    pluginId: coingeckoNftManifest.id,
    name: 'coingecko: an NFT collection shows its floor',
    check: async () => {
      const collection = await execute<{ floorPrice: number | null }>(
        createCoingeckoNftPlugin,
        coingeckoNftManifest,
        'market-data:nft',
        'ethereum',
        { action: 'collection', contract: PUDGY_PENGUINS },
      )
      if (!collection.floorPrice) throw new Error('came back without a floor')
      return `Pudgy Penguins from ${collection.floorPrice} ETH`
    },
  },
]
