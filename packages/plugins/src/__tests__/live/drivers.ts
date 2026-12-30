// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Per-connector drivers for the live conformance harness.
 *
 * Every venue is read through one uniform surface, the plugin instance, so this
 * file is a single adapter over `PluginInstance` plus a table of venues: spot,
 * futures and prediction markets alike. `every-exchange.test.ts` fails when a
 * bundled exchange is missing from the table.
 *
 * Driving the PLUGIN rather than some inner client is also the more honest
 * instrument: it is the exact surface the terminal talks to, so a venue that
 * streams fine but is mis-wired at the capability boundary now fails here.
 */

import {
  binanceFuturesMarketConnectorManifest,
  binanceMarketConnectorManifest,
  bitfinexMarketConnectorManifest,
  bitgetMarketConnectorManifest,
  bitvavoMarketConnectorManifest,
  bybitFuturesMarketConnectorManifest,
  bybitMarketConnectorManifest,
  coinbaseMarketConnectorManifest,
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
} from '../../index'
import { appNetwork } from '../../exchange-connector/network'
import type { ConnectorOptions } from '../../exchange-connector/connector'
import type { LiveDriver, WsClientLike } from './harness'
import type { PredictionEventsResponse } from '@pairlens/shared/instrument-types'
import type { Candle } from '@pairlens/shared/types'
import type {
  CapabilityId,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

// Default test pair mirrors what the user reports against: BTC-USDT.
// Each venue's own market table maps the canonical base-quote string to its
// native symbol.
const PAIR = 'BTC-USDT'
const TF = '1m'
const COUNTRY = ''

/**
 * The run leaves from an American address, as every GitHub runner's does.
 *
 * Binance and ByBit refuse those outright, so without this the two largest
 * exchanges were the two nobody checked. Binance is read where it serves the
 * same data to everybody (below). ByBit has no such place: its rows are named
 * as not checked.
 */
export const FROM_US = process.env.PAIRLENS_LIVE_FROM_US === '1'

/**
 * Where Binance answers everybody: its public copy of the prices of coins, and
 * the test network of the futures, which have no copy and speak the same way.
 */
const BINANCE_FOR_ALL = [
  ['https://api.binance.com', 'https://data-api.binance.vision'],
  ['wss://stream.binance.com', 'wss://data-stream.binance.vision'],
  ['https://fapi.binance.com', 'https://testnet.binancefuture.com'],
  ['wss://fstream.binance.com', 'wss://demo-fstream.binance.com'],
] as const

const forAll = (url: string) => {
  const found = BINANCE_FOR_ALL.find(([usual]) => url.startsWith(usual))
  return found ? found[1] + url.slice(found[0].length) : url
}

/** Kept nowhere: a list of markets of last night is no list of tonight's. */
export const FRESH: ConnectorOptions = {
  storage: { read: async () => null, write: async () => {} },
}

/** The way to Binance from here. */
export const TO_BINANCE: ConnectorOptions = FROM_US
  ? {
      ...FRESH,
      network: {
        ...appNetwork,
        fetch: (url, init) => appNetwork.fetch(forAll(url), init),
        connect: (url, events) => appNetwork.connect(forAll(url), events),
      },
    }
  : FRESH

type MakePlugin = (manifest: PluginManifest) => PluginInstance

/**
 * Adapts a plugin instance to the harness's client shape.
 *
 * One plugin per client so a check tears its venue all the way down: the ccxt
 * exchange, its market table and its sockets all hang off the instance, and a
 * shared one would leak state between checks.
 */
function pluginClient(
  plugin: PluginInstance,
  market: string,
  timeframe: string,
): WsClientLike {
  const subscribe = (
    capability: CapabilityId,
    pair: string,
    country: string,
    callback: (data: never) => void,
  ) =>
    plugin.subscribe!(
      {
        capability,
        params: { pair, timeframe },
        context: { pair, market, timeframe, mode: 'paper', country },
      },
      callback as (data: unknown) => void,
    )

  return {
    subscribeCandles: (pair, _tf, country, cb) =>
      subscribe('market-data:candles', pair, country, cb),
    subscribeTicker: (pair, country, cb) =>
      subscribe('market-data:ticker', pair, country, cb),
    subscribeOrderbook: (pair, country, cb) =>
      subscribe('market-data:orderbook', pair, country, cb),
    // The harness tears down between checks; the plugin's own destroy closes
    // the ccxt client and every socket under it, and it is awaited so that
    // work lands inside this venue's test rather than the next one's.
    destroy: async () => {
      await plugin.destroy?.()
    },
  }
}

type Overrides = Partial<
  Pick<
    LiveDriver,
    | 'pair'
    | 'timeframe'
    | 'country'
    | 'pickQuestion'
    | 'refusesUs'
    | 'minHistory'
  >
>

function driver(
  name: string,
  make: MakePlugin,
  manifest: PluginManifest,
  overrides: Overrides = {},
): LiveDriver {
  const { pair = PAIR, timeframe = TF, country = COUNTRY } = overrides
  const market = marketOf(manifest)

  return {
    ...overrides,
    name,
    pluginId: manifest.id,
    market,
    pair,
    timeframe,
    country,
    makeClient: () => pluginClient(make(manifest), market, timeframe),
    fetchHistory: async (p, tf, limit, c): Promise<Array<Candle>> => {
      const plugin = make(manifest)
      try {
        return (await plugin.execute({
          capability: 'market-data:history',
          params: { pair: p, timeframe: tf, limit },
          context: {
            pair: p,
            market,
            timeframe: tf,
            mode: 'paper',
            country: c,
          },
        })) as Array<Candle>
      } finally {
        await plugin.destroy?.()
      }
    },
  }
}

function marketOf(manifest: PluginManifest): string {
  const market = manifest.capabilities.flatMap((c) => c.markets ?? [])[0]
  if (!market) throw new Error(`${manifest.id} names no market`)
  return market
}

/**
 * A question people are trading right now.
 *
 * A prediction market closes, so no pair can be written down here. The busiest
 * open question with both outcomes still in play is asked for instead, which
 * also makes the venue's own list of events part of the check: no price on it,
 * no pair.
 */
function busiestQuestion(
  make: MakePlugin,
  manifest: PluginManifest,
): NonNullable<LiveDriver['pickQuestion']> {
  return async () => {
    const market = marketOf(manifest)
    const plugin = make(manifest)
    try {
      const page = (await plugin.execute({
        capability: 'market-data:events',
        params: { limit: 40 },
        context: {
          pair: '',
          market,
          timeframe: TF,
          mode: 'paper',
          country: COUNTRY,
        },
      })) as PredictionEventsResponse
      const questions = page.events
        .flatMap(({ id, markets }) =>
          markets.map((question) => ({ ...question, eventId: id })),
        )
        .filter(({ status, outcomes }) => {
          const price = outcomes[0]?.price ?? 0
          return status !== 'closed' && price > 0.1 && price < 0.9
        })
        .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
      const [question] = questions
      const pair = question?.outcomes[0]?.pairKey
      if (!pair) {
        throw new Error(
          `${market} listed ${page.events.length} events and none has a ` +
            `question with a price between 10 and 90 cents`,
        )
      }
      return { pair, eventId: question.eventId }
    } finally {
      await plugin.destroy?.()
    }
  }
}

function predictionDriver(
  name: string,
  make: MakePlugin,
  manifest: PluginManifest,
): LiveDriver {
  return driver(name, make, manifest, {
    pickQuestion: busiestQuestion(make, manifest),
    // One-minute bars exist only for minutes somebody traded in.
    minHistory: 1,
  })
}

const PERP = { pair: 'BTC-USDT-USDT' }

export const LIVE_DRIVERS: Array<LiveDriver> = [
  driver('okx', createOkxMarketConnectorPlugin, okxMarketConnectorManifest),
  driver(
    'binance',
    (manifest) => createBinanceMarketConnectorPlugin(manifest, TO_BINANCE),
    binanceMarketConnectorManifest,
  ),
  // The other Binance: what somebody in the US gets, on its own hosts.
  driver(
    'binance-us',
    createBinanceMarketConnectorPlugin,
    binanceMarketConnectorManifest,
    { country: 'US' },
  ),
  driver(
    'bybit',
    (manifest) => createBybitMarketConnectorPlugin(manifest, FRESH),
    bybitMarketConnectorManifest,
    { refusesUs: true },
  ),
  // The other ByBit: what somebody in Europe gets. It has nothing in USDT.
  driver(
    'bybit-eu',
    (manifest) => createBybitMarketConnectorPlugin(manifest, FRESH),
    bybitMarketConnectorManifest,
    { country: 'ES', pair: 'BTC-USDC', refusesUs: true },
  ),
  driver(
    'bitvavo',
    createBitvavoMarketConnectorPlugin,
    bitvavoMarketConnectorManifest,
    { pair: 'BTC-EUR' },
  ),
  driver(
    'coinbase',
    (manifest) => createCoinbaseMarketConnectorPlugin(manifest, FRESH),
    coinbaseMarketConnectorManifest,
    { pair: 'BTC-USD' },
  ),
  driver(
    'gate',
    (manifest) => createGateMarketConnectorPlugin(manifest, FRESH),
    gateMarketConnectorManifest,
  ),
  driver(
    'htx',
    (manifest) => createHtxMarketConnectorPlugin(manifest, FRESH),
    htxMarketConnectorManifest,
  ),
  // Upbit stays on the default host and pair on purpose. Its forming bar
  // reads IDLE most nights, and no other choice fixes that: every Upbit
  // Global market is thin (measured 2026-12-17: Singapore lists 13 markets
  // and its BTC-USDT had not traded in eight days; the busiest market in any
  // of the three regions, Indonesia's USDT-IDR, traded in 14 of the last 120
  // minutes). Unlike Kraken below, there is no liquid pair to move to, so the
  // row tests what a user gets by default and lets the idle probe say why
  // nothing formed.
  driver(
    'upbit',
    createUpbitMarketConnectorPlugin,
    upbitMarketConnectorManifest,
  ),
  driver(
    'kraken',
    (manifest) => createKrakenMarketConnectorPlugin(manifest, FRESH),
    krakenMarketConnectorManifest,
    {
      // Not the default BTC-USDT, and not a connector quirk — a liquidity one.
      // Kraken's OHLC channel emits on trades, and its USDT book is thin enough
      // that the forming-bar check is a coin flip: measured over 45s it produced
      // one update (first at 12.9s) against a 40s ceiling, where BTC-USD
      // produced ten (first at 1.9s). So the check was passing or failing on
      // whether a trade happened to land, which is what took the nightly red on
      // its first run while the connector was working correctly.
      //
      // Every other venue streams BTC-USDT comfortably, so this stays a
      // per-driver exception rather than a change of default. Widening the
      // timeout instead would only make the flake rarer and slower.
      pair: 'BTC-USD',
    },
  ),
  driver(
    'kucoin',
    (manifest) => createKucoinMarketConnectorPlugin(manifest, FRESH),
    kucoinMarketConnectorManifest,
  ),
  driver(
    'mexc',
    (manifest) => createMexcMarketConnectorPlugin(manifest, FRESH),
    mexcMarketConnectorManifest,
  ),
  driver(
    'bitget',
    (manifest) => createBitgetMarketConnectorPlugin(manifest, FRESH),
    bitgetMarketConnectorManifest,
  ),
  driver(
    'cryptocom',
    (manifest) => createCryptocomMarketConnectorPlugin(manifest, FRESH),
    cryptocomMarketConnectorManifest,
  ),
  driver(
    'bitfinex',
    (manifest) => createBitfinexMarketConnectorPlugin(manifest, FRESH),
    bitfinexMarketConnectorManifest,
  ),
  driver(
    'okx-futures',
    createOkxFuturesMarketConnectorPlugin,
    okxFuturesMarketConnectorManifest,
    PERP,
  ),
  driver(
    'binance-futures',
    (manifest) =>
      createBinanceFuturesMarketConnectorPlugin(manifest, TO_BINANCE),
    binanceFuturesMarketConnectorManifest,
    PERP,
  ),
  driver(
    'bybit-futures',
    (manifest) => createBybitFuturesMarketConnectorPlugin(manifest, FRESH),
    bybitFuturesMarketConnectorManifest,
    { ...PERP, refusesUs: true },
  ),
  driver(
    'kucoin-futures',
    (manifest) => createKucoinFuturesMarketConnectorPlugin(manifest, FRESH),
    kucoinFuturesMarketConnectorManifest,
    PERP,
  ),
  driver(
    'kraken-futures',
    (manifest) => createKrakenFuturesMarketConnectorPlugin(manifest, FRESH),
    krakenFuturesMarketConnectorManifest,
    { pair: 'BTC-USD-USD' },
  ),
  driver(
    'hyperliquid',
    createHyperliquidMarketConnectorPlugin,
    hyperliquidMarketConnectorManifest,
    { pair: 'BTC-USDC-USDC' },
  ),
  predictionDriver(
    'kalshi',
    createKalshiMarketConnectorPlugin,
    kalshiMarketConnectorManifest,
  ),
  predictionDriver(
    'polymarket',
    createPolymarketMarketConnectorPlugin,
    polymarketMarketConnectorManifest,
  ),
]

/**
 * Optional comma-separated allowlist of connector names; empty means every one
 * this address can reach.
 *
 * It lives here, beside the drivers, because both live suites iterate them and
 * a filter applied in only one is worse than none: the run looks narrowed while
 * the other file quietly calls every venue anyway.
 */
const ONLY = (process.env.PAIRLENS_LIVE_MARKETS ?? '')
  .split(',')
  .map((name) => name.trim().toLowerCase())
  .filter(Boolean)

const KNOWN = new Set(LIVE_DRIVERS.map((d) => d.name))
// A typo would otherwise silently shrink the run — possibly to nothing — and
// still report success, the one outcome a drift detector must never fake.
const UNKNOWN = ONLY.filter((name) => !KNOWN.has(name))
if (UNKNOWN.length > 0) {
  throw new Error(
    `PAIRLENS_LIVE_MARKETS names unknown connectors: ${UNKNOWN.join(', ')}. ` +
      `Known: ${[...KNOWN].join(', ')}`,
  )
}

/** The drivers this run will actually exercise. */
export const SELECTED_DRIVERS: Array<LiveDriver> =
  ONLY.length > 0
    ? LIVE_DRIVERS.filter((d) => ONLY.includes(d.name))
    : LIVE_DRIVERS.filter((d) => !(FROM_US && d.refusesUs))

/** Named so a narrowed run can never be read as a full sweep. */
export const SKIPPED_DRIVER_NAMES: Array<string> = LIVE_DRIVERS.filter(
  (d) => !SELECTED_DRIVERS.includes(d),
).map((d) => d.name)
