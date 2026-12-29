// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * ByBit's perpetuals settled in dollars, USDT and USDC.
 * Written from https://bybit-exchange.github.io/docs/v5/intro
 *
 * What is not obvious about it:
 * - Futures that end are on the same list, and so are perpetuals that are not
 *   open yet, when it is asked for them by name. Those trade in an auction
 *   first and then like any other.
 * - A size is always in coins. 1000PEPE is a coin of its own here, worth a
 *   thousand PEPE. The name of one settled in USDC ends in PERP.
 * - The stream of a price is whole once and then only says what changed.
 * - It counts what is held twice, once for who is long and once for who is
 *   short. The number for one side has another name.
 * - ByBit EU has none of these. Prices are the same for everybody.
 */

import { accountSocket, bybitAccount } from './bybit-account'
import { get, pages, plain, priceSocket, reads } from './bybit-shared'
import type { BybitTicker, Fields } from './bybit-shared'
import type { ExchangeFile } from '../format'
import type { Funding, Market } from '../types'

type BybitContract = {
  symbol: string
  contractType: string
  status: string
  baseCoin: string
  quoteCoin: string
  settleCoin: string
  leverageFilter: { maxLeverage: string }
  priceFilter: { tickSize: string }
  lotSizeFilter: {
    qtyStep: string
    minOrderQty: string
    maxOrderQty: string
    minNotionalValue?: string
  }
  preListingInfo?: { curAuctionPhase: string } | null
}

const ENDLESS = 'LinearPerpetual'

function market(raw: BybitContract): Array<Market> {
  if (raw.contractType !== ENDLESS) return []
  const { lotSizeFilter: size, preListingInfo: before } = raw
  return [
    {
      id: raw.symbol,
      kind: 'perp',
      base: raw.baseCoin,
      quote: raw.quoteCoin,
      settle: raw.settleCoin,
      open:
        raw.status === 'Trading' ||
        before?.curAuctionPhase === 'ContinuousTrading',
      price: { step: plain(raw.priceFilter.tickSize) },
      size: {
        step: plain(size.qtyStep),
        min: plain(size.minOrderQty),
        max: plain(size.maxOrderQty),
        ...(size.minNotionalValue
          ? { minWorth: plain(size.minNotionalValue) }
          : {}),
      },
      contractSize: 1,
      maxLeverage: Number(raw.leverageFilter.maxLeverage),
    },
  ]
}

const list = (about: Fields) =>
  pages(
    '/market/instruments-info',
    { category: 'linear', ...about, limit: 1_000 },
    (all: Array<BybitContract>) => all.flatMap(market),
  )

/** Where nothing else is said. */
const USUAL_HOURS = 8

function funding(raw: BybitTicker, ts: number): Array<Funding> {
  // One that ends pays nothing.
  if (!raw.fundingRate) return []
  return [
    {
      id: raw.symbol,
      rate: Number(raw.fundingRate),
      everyHours: Number(raw.fundingIntervalHour) || USUAL_HOURS,
      nextAt: Number(raw.nextFundingTime) || null,
      mark: Number(raw.markPrice) || null,
      index: Number(raw.indexPrice) || null,
      ts,
    },
  ]
}

export const bybitFutures: ExchangeFile = {
  ...reads('linear'),
  id: 'bybit-futures',
  name: 'ByBit Futures',
  kinds: ['perp'],
  sockets: {
    prices: priceSocket('linear'),
    account: accountSocket('linear'),
  },
  markets: () => [list({}), list({ status: 'PreLaunch' })],

  fundings: () => ({
    asks: [
      get('/market/tickers', { category: 'linear' }, ({ list: all }, at) =>
        all.flatMap((raw: BybitTicker) => funding(raw, at)),
      ),
    ],
    read: ([all]) => all,
  }),
  pastFundingsPerAsk: 200,
  pastFundings: ({ id }, { limit, before }) =>
    get(
      '/market/funding/history',
      {
        category: 'linear',
        symbol: id,
        limit,
        endTime: before === null ? undefined : before - 1,
      },
      ({ list: all }) =>
        all.map(
          (raw: { fundingRate: string; fundingRateTimestamp: string }) => ({
            rate: Number(raw.fundingRate),
            ts: Number(raw.fundingRateTimestamp),
          }),
        ),
    ),
  pastOpenInterest: ({ id }, hours) =>
    get(
      '/market/open-interest',
      {
        category: 'linear',
        symbol: id,
        intervalTime: '1h',
        limit: Math.min(hours, 200),
      },
      ({ list: all }) =>
        all.map((raw: { singleOpenInterest: string; timestamp: string }) => ({
          openInterest: Number(raw.singleOpenInterest),
          ts: Number(raw.timestamp),
        })),
    ),
  account: bybitAccount('linear'),
}
