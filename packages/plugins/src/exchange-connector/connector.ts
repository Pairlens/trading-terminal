// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An exchange of our own library as a connector, for coins, for perpetuals or
 * for what people bet on.
 *
 * The library talks to the exchange. The shell every exchange connector shares
 * (`cex-connector`) keeps the accounts and answers the terminal. This file is
 * what is in between: pair keys to markets, and their data to the shapes the
 * panels read. What belongs to somebody's account is in `accounts.ts`, what only
 * a perpetual has in `funding.ts`, and what there is to bet on in
 * `predictions.ts`.
 *
 * An exchange with both kinds has two connectors, and each only knows the
 * markets of its own kind. So with one key in both of them, an order is told of
 * by the one it belongs to.
 */

import {
  createExchange,
  isExchangeError,
} from '@pairlens/fast-exchange-connectors'
import { latencyMonitor } from '@pairlens/market-engine/latency'
import { createCexConnectorPlugin } from '../cex-connector'
import { contractUnits, spotUnits } from '../lib/order-units'
import { parseFundingRequest } from './funding-request'
import { createAccounts } from './accounts'
import { createFundingReads } from './funding'
import { deviceStorage, pairOf } from './kept-markets'
import { appError, appNetwork } from './network'
import { createOutcomeNames } from './outcome-names'
import { createPredictionReads } from './predictions'
import type {
  Candle,
  Exchange,
  ExchangeFile,
  MarketKind,
  MarketName,
  Network,
  OutcomeName,
  Ticker,
  Timeframe,
} from '@pairlens/fast-exchange-connectors'
import type { TickerSnapshot } from '@pairlens/market-engine/types'
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type {
  BulkTickersResponse,
  PredictionEventsQuery,
} from '@pairlens/shared/instrument-types'
import type { CexConnectorSpec, CexCredentials } from '../cex-connector'
import type { AccountRules } from './accounts'
import type { MarketsStorage } from './kept-markets'
import type { NamesStorage, OutcomeNames } from './outcome-names'
import type { UpDownSeries } from './predictions'

export type Connector = AccountRules & {
  file: ExchangeFile
  kind: MarketKind
  marketId: string
  /** What people call it, where that is not the exchange's own name. */
  name?: string
  /** Empty for one whose accounts are wallets. */
  credentialKeys: CexConnectorSpec<CexCredentials>['credentialKeys']
  isWallet?: boolean
  defaultMode: 'paper' | 'live'
  /** Throws for a country the exchange has nothing for, not even prices. */
  geoCheck?: (country: string) => void
  /**
   * For perpetuals: how much is held is asked for one contract at a time. The
   * others say it of all of them, together with what they cost.
   */
  interestIsAskedEach?: boolean
  /** For outcomes: what a contract pays in. */
  collateral?: string
  /** For outcomes: its crypto windows that open again and again. */
  upDown?: Array<UpDownSeries>
  /** For outcomes: they are only numbers there, so pair keys are made of words. */
  hasNumbersOnly?: boolean
}

export type ConnectorOptions = {
  network?: Network
  storage?: MarketsStorage
  /** Where the names of outcomes are kept. Null for nowhere. */
  names?: NamesStorage | null
}

/** Two parts are coins, and three a perpetual with what it is settled in. */
export function marketOf(pair: string): MarketName {
  const [base = '', quote = '', settle = ''] = pair.trim().split(/[-/:]/)
  return { base, quote, settle }
}

/** An outcome has one name, with dashes of its own in it. */
const outcomeOf = (pair: string): OutcomeName => ({
  outcome: pair.trim().toUpperCase(),
})

/** Events to look through for one whose name this device does not know. */
const SEARCHED = 10

/** The terminal writes "not said" as 0 here, and the panels know it. */
const snapshotOf = (ticker: Ticker): TickerSnapshot => ({
  last: ticker.last,
  bid: ticker.bid ?? 0,
  ask: ticker.ask ?? 0,
  high24h: ticker.high24h ?? 0,
  low24h: ticker.low24h ?? 0,
  volume24h: ticker.volume24h ?? ticker.quoteVolume24h ?? 0,
  change24h: ticker.change24h ?? 0,
  ts: ticker.ts,
})

export function createConnectorPlugin(
  connector: Connector,
  manifest: PluginManifest,
  options: ConnectorOptions = {},
): PluginInstance {
  const { file, kind, marketId, name = file.name } = connector
  const named = kind === 'outcome' ? outcomeOf : marketOf
  const storage = options.storage ?? deviceStorage
  const warn = (what: string, error: unknown) =>
    console.warn(
      `[${marketId}] ${what}: ${error instanceof Error ? error.message : String(error)}`,
    )

  const network = options.network ?? appNetwork
  const names: OutcomeNames | null = connector.hasNumbersOnly
    ? createOutcomeNames({
        marketId,
        ...(options.names === undefined ? {} : { storage: options.names }),
        search: (text) => exchange.events({ text }, SEARCHED),
        open: (address) => exchange.events({ id: address }, 1),
        lookUp: async (id) => {
          try {
            return await exchange.market({ outcome: id })
          } catch (error) {
            if (isExchangeError(error) && error.kind === 'unlisted') return null
            throw error
          }
        },
      })
    : null
  const exchange: Exchange = createExchange(file, {
    network,
    kinds: [kind],
    ...(names ? { outcomeId: names.idOf } : {}),
    ...(kind === 'outcome'
      ? {}
      : {
          // Asked for right away, so a chart does not wait for the list.
          markets: storage.read(file.id, kind).catch(() => null),
          onMarkets: (kept) => {
            storage
              .write(file.id, kind, kept)
              .catch((error: unknown) => warn('list not kept', error))
          },
        }),
    onLatency: (ms) => latencyMonitor.record(marketId, ms),
    onError: (error) => warn('stream', error),
  })

  /** Its test network, for paper accounts. Nobody needs it before there is one. */
  let testNetwork: Exchange | null = null
  const accounts = createAccounts({
    ...connector,
    name,
    marketOf: named,
    ...(names
      ? { pairOf: ({ id, base }) => names.keyOf({ id, name: base }) }
      : {}),
    pastIsPerMarket: file.account?.pastOrdersOf !== undefined,
    exchange: (mode) => {
      if (mode === 'live') return exchange
      if (file.rest({ region: null, paper: true, broker: null }) === null) {
        throw new Error(
          `${name} has no paper trading environment: switch this credential to live or paper-trade on another venue`,
        )
      }
      testNetwork ??= createExchange(file, {
        network,
        kinds: [kind],
        paper: true,
        onError: (error) => warn('test network', error),
      })
      return testNetwork
    },
  })

  /** Asks, with errors the terminal knows. */
  const from = async <T>(country: string, ask: () => Promise<T>) => {
    exchange.setRegion(country || null)
    try {
      return await ask()
    } catch (error) {
      throw appError(error, name, country)
    }
  }

  const every = (timeframe: string): Timeframe => {
    if (exchange.timeframes.includes(timeframe as Timeframe)) {
      return timeframe as Timeframe
    }
    throw new Error(
      `${name} has no candles of ${timeframe}. It has ${exchange.timeframes.join(', ')}`,
    )
  }

  /** A stream that ends says so once. One that waits goes on by itself. */
  const states =
    (what: string, pair: string) =>
    (state: { is: string; error?: unknown }): void => {
      if (state.is === 'refused') warn(`${what} ${pair}`, state.error)
    }

  const spec: CexConnectorSpec<CexCredentials> = {
    id: manifest.id,
    marketId,
    credentialKeys: connector.credentialKeys,
    ...(connector.isWallet ? { isWallet: true } : {}),
    defaultMode: connector.defaultMode,
    ...(file.needsApp ? { requiresDesktop: true } : {}),
    ...(connector.geoCheck ? { geoCheck: connector.geoCheck } : {}),
    createWsClient: () => ({
      subscribeCandles: (pair, timeframe, country, callback) => {
        exchange.setRegion(country || null)
        return exchange.watchCandles(
          named(pair),
          every(timeframe),
          ({ whole, candles }) =>
            callback({ type: whole ? 'snapshot' : 'update', candles }),
          states('candles', pair),
        )
      },
      subscribeTicker: (pair, country, callback) => {
        exchange.setRegion(country || null)
        return exchange.watchTicker(
          named(pair),
          (ticker) => callback({ type: 'ticker', ticker: snapshotOf(ticker) }),
          states('ticker', pair),
        )
      },
      subscribeOrderbook: (pair, country, callback) => {
        exchange.setRegion(country || null)
        return exchange.watchBook(
          named(pair),
          (book) => callback({ type: 'snapshot', ...book }),
          states('book', pair),
        )
      },
      ...(file.watchTrades || (file.asksEveryMs && file.trades)
        ? {
            subscribeTrades: (pair, country, callback) => {
              exchange.setRegion(country || null)
              return exchange.watchTrades(
                named(pair),
                (trades) => callback({ type: 'update', trades }),
                states('trades', pair),
              )
            },
          }
        : {}),
      // The exchange is one for the whole plugin and ends with it.
      destroy: () => {},
    }),
    fetchCandles: (
      pair,
      timeframe,
      limit,
      country,
      endTs,
      canWait = false,
      startTs,
    ): Promise<Array<Candle>> =>
      from(country, () =>
        exchange.candles(named(pair), every(timeframe), {
          limit,
          canWait,
          ...(endTs !== undefined ? { before: endTs } : {}),
          ...(startTs !== undefined ? { after: startTs } : {}),
        }),
      ),
    ...accounts,
    ...(kind === 'outcome'
      ? {
          orders: {
            venue: name,
            units: contractUnits,
            // What it costs on screen, which no limit order needs.
            options: ['marketPrice'],
          },
        }
      : kind === 'spot'
        ? {
            fetchTickerSnapshot: (country) =>
              from(country, () => allPrices(exchange, marketId)),
            orders: {
              venue: name,
              units: spotUnits,
              options: [
                'trigger',
                'exits',
                ...(file.account?.takesPairs ? (['bracket'] as const) : []),
              ],
            },
          }
        : {
            orders: {
              venue: name,
              units: contractUnits,
              options: ['trigger', 'exits', 'reduceOnly', 'leverage'],
            },
          }),
  }

  const instance = createCexConnectorPlugin(spec, manifest)
  const funding =
    kind === 'perp'
      ? createFundingReads(
          exchange,
          marketId,
          marketOf,
          connector.interestIsAskedEach ?? false,
        )
      : null
  const predictions =
    kind === 'outcome'
      ? createPredictionReads(exchange, {
          marketId,
          collateral: connector.collateral ?? 'USD',
          upDown: connector.upDown ?? [],
          ...(names ? { keyOf: names.keyOf } : {}),
        })
      : null

  /** What no coin can be asked, and so no hook of the shell. Null for the rest. */
  const special = ({
    capability,
    params,
  }: PluginExecuteParams): (() => Promise<unknown>) | null => {
    if (funding && capability === 'market-data:funding') {
      return () => funding(parseFundingRequest(params))
    }
    if (predictions && capability === 'market-data:events') {
      return () => predictions.events(params)
    }
    if (predictions && capability === 'market-data:discovery:search') {
      const { query = '', limit } = params as PredictionEventsQuery
      return () => predictions.search(query, limit)
    }
    return null
  }

  return {
    ...instance,
    execute: async (params) => {
      const ask = special(params)
      if (!ask) return instance.execute(params)
      const { country } = params.context
      connector.geoCheck?.(country)
      return from(country, ask)
    },
    destroy: async () => {
      await instance.destroy?.()
      exchange.close()
      testNetwork?.close()
    },
  }
}

/** What every coin costs. A pair that is not in here is not traded there. */
async function allPrices(
  exchange: Exchange,
  marketId: string,
): Promise<BulkTickersResponse> {
  const [all, markets] = await Promise.all([
    exchange.tickers(),
    exchange.markets(),
  ])
  const tickers = markets.flatMap((market) => {
    const said = all.get(market.id)
    if (!market.open || !said) return []
    return {
      symbol: pairOf(market),
      price: said.last,
      change24h: said.change24h ?? 0,
      ...(said.quoteVolume24h === null
        ? {}
        : { volume24h: said.quoteVolume24h }),
    }
  })
  return { market: marketId, tickers, ts: Date.now() }
}
