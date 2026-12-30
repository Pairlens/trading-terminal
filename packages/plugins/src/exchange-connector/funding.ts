// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What everybody pays for holding a perpetual, how much of it is held, and what
 * they all cost: `market-data:funding`, for an exchange of our own library.
 */

import { SharedReads } from '../lib/shared-reads'
import { pairOf } from './kept-markets'
import type {
  Exchange,
  FundingRate,
  Market,
  MarketName,
  PastOpenInterest,
  Ticker,
} from '@pairlens/fast-exchange-connectors'
import type {
  BulkTickersResponse,
  FundingHistoryResponse,
  FundingSnapshotResponse,
  OpenInterestEntry,
  OpenInterestResponse,
} from '@pairlens/shared/instrument-types'
import type { FundingRequest } from './funding-request'

/** What an exchange pays is worked out once a minute, on every one of them. */
const RATES_TTL_MS = 45_000
/** Four panels ask the same at the same moment, and a list is read, not watched. */
const PRICES_TTL_MS = 25_000
const HISTORY_TTL_MS = 300_000
/** Contracts asked for one by one, where no answer has all of them. */
const MOST_CONTRACTS = 24
/** A month of payments every hour, and some to spare. */
const MOST_PAYMENTS = 800
/** The first of these is a little over a day ago. */
const HOURS_OF_A_DAY = 25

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
  marketOf: (pair: string) => MarketName,
  /** It tells what is held of one contract at a time (Binance). */
  interestIsAskedEach: boolean,
): (request: FundingRequest) => Promise<FundingAnswer> {
  const rates = new SharedReads<Array<FundingRate>>(RATES_TTL_MS)
  const prices = new SharedReads<Map<string, Ticker>>(PRICES_TTL_MS)
  const interest = new SharedReads<PastOpenInterest>(PRICES_TTL_MS)
  const payments = new SharedReads<FundingHistoryResponse>(HISTORY_TTL_MS)
  const lastDay = new SharedReads<Array<PastOpenInterest>>(HISTORY_TTL_MS)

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
      const pair = pairOf(market)
      if (only && !only.has(pair)) continue
      const row = toRow(pair, market, value)
      if (row) rows.push(row)
    }
    return rows
  }

  /** One that fails is left out, unless all of them do. */
  const interestOfEach = async (
    wanted: Array<string>,
  ): Promise<Array<OpenInterestEntry>> => {
    const names = new Set(wanted.map((pair) => pair.toUpperCase()))
    const markets = (await exchange.markets())
      .filter((market) => market.open && names.has(pairOf(market)))
      .slice(0, MOST_CONTRACTS)
    const said = await Promise.allSettled(
      markets.map(async (market): Promise<OpenInterestEntry> => {
        const { openInterest, ts } = await interest.read(market.id, () =>
          exchange.openInterest(market),
        )
        return {
          pair: pairOf(market),
          base: market.base.toUpperCase(),
          amount: openInterest,
          contractSize: 1,
          ts,
        }
      }),
    )
    const entries = said.flatMap((each) =>
      each.status === 'fulfilled' ? each.value : [],
    )
    const failed = said.find((each) => each.status === 'rejected')
    if (failed && entries.length === 0) throw failed.reason
    return entries
  }

  const interestOfAll = async (
    wanted: Array<string>,
  ): Promise<Array<OpenInterestEntry>> =>
    perPair<Ticker, OpenInterestEntry>(
      await prices.read('*', () => exchange.tickers()),
      wanted,
      (pair, _, { openInterest, mark, last, ts }) =>
        openInterest === null
          ? null
          : {
              pair,
              base: pair.split('-')[0],
              // In coins already, so one "contract" is one coin.
              amount: openInterest,
              contractSize: 1,
              value: openInterest * (mark ?? last),
              ts,
            },
    )

  /** How it went over the last day, where the exchange says so to us. */
  const withLastDay = async (
    entry: OpenInterestEntry,
  ): Promise<OpenInterestEntry> => {
    const hours = await lastDay
      .read(entry.pair, () =>
        exchange.pastOpenInterest(marketOf(entry.pair), HOURS_OF_A_DAY),
      )
      .catch(() => [])
    const hourly = hours.map(({ openInterest }) => openInterest)
    const change24h = changeOverSeries(hourly)
    return change24h === null ? entry : { ...entry, change24h, hourly }
  }

  return async (request) => {
    const ts = Date.now()
    switch (request.action) {
      case 'funding-rates': {
        const said = await rates.read('*', () => exchange.fundingRates())
        const entries = await perPair(
          said.map((each) => [each.id, each] as [string, FundingRate]),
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
        const entries = interestIsAskedEach
          ? await interestOfEach(request.pairs)
          : await interestOfAll(request.pairs)
        return {
          market: marketId,
          entries: request.history
            ? await Promise.all(entries.map(withLastDay))
            : entries,
          supported: true,
          ts,
        }
      }
      case 'quotes': {
        const said = await prices.read('*', () => exchange.tickers())
        const tickers = await perPair(
          said,
          undefined,
          (symbol, { maxLeverage }, { last, change24h, quoteVolume24h }) =>
            change24h === null
              ? null
              : {
                  symbol,
                  price: last,
                  change24h,
                  ...say('volume24h', quoteVolume24h),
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
            exchange.pastFundingRates(market, limit),
            rates.read('*', () => exchange.fundingRates()),
          ])
          return {
            market: marketId,
            pair: pairOf(market),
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

/**
 * Fractional change between the ends of an open-interest series.
 *
 * Null unless both ends are usable: a series with one sample, or one whose
 * oldest sample is zero, has no change to report — and dividing by it would
 * publish `Infinity` as a percentage.
 */
export function changeOverSeries(values: Array<number>): number | null {
  if (values.length < 2) return null
  const first = values[0]
  const last = values[values.length - 1]
  if (!(first > 0)) return null
  return (last - first) / first
}
