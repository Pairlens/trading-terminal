// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An exchange of our own library as a connector for perpetual futures.
 *
 * The library talks to the exchange. The shell every exchange connector shares
 * (`cex-connector`) keeps the accounts and answers the terminal. This file is
 * what is in between: pair keys to markets, their data to the shapes the panels
 * read, and what everybody pays for holding (`market-data:funding`). What
 * belongs to somebody's account is in `accounts.ts`.
 */

import { createExchange } from '@pairlens/fast-exchange-connectors'
import { latencyMonitor } from '@pairlens/market-engine/latency'
import { createCexConnectorPlugin } from '../cex-connector'
import { parseFundingRequest } from '../ccxt-futures-connector/funding-request'
import { contractUnits } from '../lib/order-units'
import { SharedReads } from '../lib/shared-reads'
import { createPerpAccounts } from './accounts'
import { deviceStorage, perpPair } from './kept-markets'
import { appError, appNetwork } from './network'
import type {
  Candle,
  Exchange,
  ExchangeFile,
  Funding,
  Market,
  MarketName,
  Network,
  Ticker,
  Timeframe,
} from '@pairlens/fast-exchange-connectors'
import type { TickerSnapshot } from '@pairlens/market-engine/types'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type {
  BulkTickersResponse,
  FundingHistoryResponse,
  FundingSnapshotResponse,
  OpenInterestResponse,
} from '@pairlens/shared/instrument-types'
import type { FundingRequest } from '../ccxt-futures-connector/funding-request'
import type { CexConnectorSpec, CexCredentials } from '../cex-connector'
import type { PerpAccountsOptions } from './accounts'
import type { MarketsStorage } from './kept-markets'

export type PerpConnector = {
  file: ExchangeFile
  marketId: string
  credentialKeys: CexConnectorSpec<CexCredentials>['credentialKeys']
  keyOf: PerpAccountsOptions['keyOf']
  aboutKey: string
  defaultMode: 'paper' | 'live'
  /**
   * Throws where somebody may not trade. Asked before an order that opens, and
   * never before one that closes or a cancel: getting out always works.
   */
  tradeGeoCheck?: PerpAccountsOptions['tradeGeoCheck']
}

export type PerpConnectorOptions = {
  network?: Network
  storage?: MarketsStorage
}

/** What an exchange pays is worked out once a minute, on every one of them. */
const RATES_TTL_MS = 45_000
/** Four panels ask the same at the same moment, and a list is read, not watched. */
const PRICES_TTL_MS = 25_000
const HISTORY_TTL_MS = 300_000
/** A month of payments every hour, and some to spare. */
const MOST_PAYMENTS = 800

/** `BTC-USDC-USDC`. Two parts name no perpetual, and the exchange says so. */
export function marketOf(pair: string): MarketName {
  const [base = '', quote = '', settle] = pair.trim().split(/[-/:]/)
  return { base, quote, ...(settle ? { settle } : {}) }
}

/** The terminal writes "not said" as 0 here, and the panels know it. */
const snapshotOf = (ticker: Ticker): TickerSnapshot => ({
  last: ticker.last,
  bid: ticker.bid ?? 0,
  ask: ticker.ask ?? 0,
  high24h: ticker.high24h ?? 0,
  low24h: ticker.low24h ?? 0,
  volume24h: ticker.volume24h ?? 0,
  change24h: ticker.change24h ?? 0,
  ts: ticker.ts,
})

export function createPerpConnectorPlugin(
  connector: PerpConnector,
  manifest: PluginManifest,
  options: PerpConnectorOptions = {},
): PluginInstance {
  const { file, marketId } = connector
  const storage = options.storage ?? deviceStorage
  const warn = (what: string, error: unknown) =>
    console.warn(
      `[${marketId}] ${what}: ${error instanceof Error ? error.message : String(error)}`,
    )

  const network = options.network ?? appNetwork
  const exchange: Exchange = createExchange(file, {
    network,
    // Asked for right away, so a chart does not wait for the list.
    markets: storage.read(file.id).catch(() => null),
    onMarkets: (list, at) => {
      storage
        .write(file.id, { list, at })
        .catch((error: unknown) => warn('list not kept', error))
    },
    onLatency: (ms) => latencyMonitor.record(marketId, ms),
    onTrouble: (error) => warn('stream', error),
  })

  /** Its test network, for paper accounts. Nobody needs it before there is one. */
  let testNetwork: Exchange | null = null
  const accounts = createPerpAccounts({
    name: file.name,
    marketOf,
    keyOf: connector.keyOf,
    aboutKey: connector.aboutKey,
    tradeGeoCheck: connector.tradeGeoCheck,
    exchange: (mode) => {
      if (mode === 'live') return exchange
      testNetwork ??= createExchange(file, {
        network,
        paper: true,
        onTrouble: (error) => warn('test network', error),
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
      throw appError(error, file.name, country)
    }
  }

  const every = (timeframe: string): Timeframe => {
    if (exchange.timeframes.includes(timeframe as Timeframe)) {
      return timeframe as Timeframe
    }
    throw new Error(`Unsupported timeframe: ${timeframe}`)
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
    defaultMode: connector.defaultMode,
    ...(file.needsApp ? { requiresDesktop: true } : {}),
    createWsClient: () => ({
      subscribeCandles: (pair, timeframe, country, callback) => {
        exchange.setRegion(country || null)
        return exchange.watchCandles(
          marketOf(pair),
          every(timeframe),
          ({ whole, candles }) =>
            callback({ type: whole ? 'snapshot' : 'update', candles }),
          states('candles', pair),
        )
      },
      subscribeTicker: (pair, country, callback) => {
        exchange.setRegion(country || null)
        return exchange.watchTicker(
          marketOf(pair),
          (ticker) => callback({ type: 'ticker', ticker: snapshotOf(ticker) }),
          states('ticker', pair),
        )
      },
      subscribeOrderbook: (pair, country, callback) => {
        exchange.setRegion(country || null)
        return exchange.watchBook(
          marketOf(pair),
          (book) => callback({ type: 'snapshot', ...book }),
          states('book', pair),
        )
      },
      subscribeTrades: (pair, country, callback) => {
        exchange.setRegion(country || null)
        return exchange.watchTrades(
          marketOf(pair),
          (trades) => callback({ type: 'update', trades }),
          states('trades', pair),
        )
      },
      // The exchange is one for the whole plugin and ends with it.
      destroy: () => {},
    }),
    fetchCandles: (
      pair,
      timeframe,
      limit,
      country,
      endTs,
    ): Promise<Array<Candle>> =>
      from(country, () =>
        exchange.candles(marketOf(pair), every(timeframe), {
          limit,
          ...(endTs !== undefined ? { before: endTs } : {}),
        }),
      ),
    ...accounts,
    orders: {
      venue: file.name,
      units: contractUnits,
      options: ['trigger', 'exits', 'reduceOnly', 'leverage'],
    },
  }

  const instance = createCexConnectorPlugin(spec, manifest)
  const funding = createFundingReads(exchange, marketId)

  return {
    ...instance,
    // Not a hook of the shell: no spot exchange can be asked this.
    execute: (params) =>
      params.capability === 'market-data:funding'
        ? from(params.context.country, () =>
            funding(parseFundingRequest(params.params)),
          )
        : instance.execute(params),
    destroy: async () => {
      await instance.destroy?.()
      exchange.close()
      testNetwork?.close()
    },
  }
}

// Funding, open interest and the prices of everything

type FundingAnswer =
  | FundingSnapshotResponse
  | OpenInterestResponse
  | FundingHistoryResponse
  | BulkTickersResponse

/** A key of the answer, only when there is something to say. */
const say = <TKey extends string>(
  key: TKey,
  value: number | null | undefined,
) =>
  (value === null || value === undefined ? {} : { [key]: value }) as {
    [K in TKey]?: number
  }

export function createFundingReads(
  exchange: Exchange,
  marketId: string,
): (request: FundingRequest) => Promise<FundingAnswer> {
  const rates = new SharedReads<Array<Funding>>(RATES_TTL_MS)
  const prices = new SharedReads<Map<string, Ticker>>(PRICES_TTL_MS)
  const payments = new SharedReads<FundingHistoryResponse>(HISTORY_TTL_MS)

  /** What was said about each market, for the pairs somebody wants. */
  const perPair = async <T, TRow>(
    said: Iterable<[string, T]>,
    wanted: Array<string> | undefined,
    toRow: (pair: string, market: Market, value: T) => TRow | null,
  ): Promise<Array<TRow>> => {
    const byId = new Map(
      (await exchange.markets()).map((market) => [market.id, market]),
    )
    const only = wanted && new Set(wanted.map((pair) => pair.toUpperCase()))
    const rows: Array<TRow> = []
    for (const [id, value] of said) {
      const market = byId.get(id)
      if (!market?.open) continue
      const pair = perpPair(market)
      if (only && !only.has(pair)) continue
      const row = toRow(pair, market, value)
      if (row) rows.push(row)
    }
    return rows
  }

  return async (request) => {
    const ts = Date.now()
    switch (request.action) {
      case 'funding-rates': {
        const said = await rates.read('*', () => exchange.fundings())
        const entries = await perPair(
          said.map((each) => [each.id, each] as [string, Funding]),
          request.pairs,
          (pair, { quote }, each) => ({
            pair,
            base: pair.split('-')[0],
            quote,
            fundingRate: each.rate,
            intervalHours: each.everyHours,
            intervalKnown: true,
            ...say('nextFundingMs', each.nextAt),
            ...say('markPrice', each.mark),
            ...say('indexPrice', each.index),
            ts: each.ts,
          }),
        )
        return {
          market: marketId,
          entries: entries.slice(0, request.limit),
          ts,
        }
      }
      case 'open-interest': {
        const said = await prices.read('*', () => exchange.tickers())
        const entries = await perPair(
          said,
          request.pairs,
          (pair, _, { openInterest, mark, last, ts: saidAt }) =>
            openInterest === null
              ? null
              : {
                  pair,
                  base: pair.split('-')[0],
                  // In coins already, so one "contract" is one coin.
                  amount: openInterest,
                  contractSize: 1,
                  value: openInterest * (mark ?? last),
                  ts: saidAt,
                },
        )
        return { market: marketId, entries, supported: true, ts }
      }
      case 'quotes': {
        const said = await prices.read('*', () => exchange.tickers())
        const tickers = await perPair(
          said,
          undefined,
          (symbol, { maxLeverage }, { last, change24h, worth24h }) =>
            change24h === null
              ? null
              : {
                  symbol,
                  price: last,
                  change24h,
                  ...say('volume24h', worth24h),
                  ...say('maxLeverage', maxLeverage),
                },
        )
        return { market: marketId, tickers, ts }
      }
      case 'funding-history': {
        const limit = Math.min(
          Math.max(1, Math.floor(request.limit ?? 100)),
          MOST_PAYMENTS,
        )
        return payments.read(`${request.pair} ${limit}`, async () => {
          const market = await exchange.market(marketOf(request.pair))
          const [points, all] = await Promise.all([
            exchange.pastFundings(market, limit),
            rates.read('*', () => exchange.fundings()),
          ])
          return {
            market: marketId,
            pair: perpPair(market),
            points,
            intervalHours:
              all.find(({ id }) => id === market.id)?.everyHours ?? 8,
            ts,
          }
        })
      }
    }
  }
}
