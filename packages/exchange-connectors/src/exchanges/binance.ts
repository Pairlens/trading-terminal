// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Binance spot, and Binance.US, which is another exchange with the same API.
 * Written from https://developers.binance.com/docs/binance-spot-api-docs
 *
 * What is not obvious about it:
 * - Somebody in the US gets Binance.US: other markets, other prices, other
 *   accounts.
 * - It has two test networks. This is the one called Demo Mode, whose keys come
 *   from demo.binance.com and are good for futures as well, and whose prices are
 *   near the real ones. testnet.binance.vision has other keys and other prices.
 * - The whole list of markets is 18 MB, and seven of eight are closed for good.
 *   Asked the right way it is 2.6 MB.
 * - The stream of a book tells of changes at any price. The book itself ends
 *   after 1,000 levels, so what changes behind the last one is of no use, and
 *   once the price has moved far it has to be asked for again.
 * - A stream that does not exist is taken without a word, and stays silent.
 * - A connection may be sent five frames a second. One more and it hangs up.
 */

import { accountSocket, binanceAccount } from './binance-account'
import {
  TIMEFRAMES,
  candle,
  day,
  get,
  named,
  plain,
  priceSocket,
  refusal,
  rule,
  stream,
  trade,
  wholeBook,
} from './binance-shared'
import type { BinanceDay } from './binance-shared'
import type { ExchangeFile, Where } from '../format'
import type { Market } from '../types'

type BinanceMarket = {
  symbol: string
  status: string
  baseAsset: string
  quoteAsset: string
  filters: Array<{ filterType: string } & Record<string, string>>
}

export const isUs = ({ region, paper }: Where): boolean =>
  !paper && region?.toUpperCase() === 'US'

function market(raw: BinanceMarket): Market {
  const { step, min, max } = sizes(raw)
  const { minNotional } = rule(raw.filters, 'NOTIONAL', 'MIN_NOTIONAL')
  return {
    id: raw.symbol,
    kind: 'spot',
    base: raw.baseAsset,
    quote: raw.quoteAsset,
    open: raw.status === 'TRADING',
    price: { step: plain(rule(raw.filters, 'PRICE_FILTER').tickSize ?? '1') },
    size: {
      step,
      min,
      max,
      ...(minNotional ? { minWorth: plain(minNotional) } : {}),
    },
    contractSize: 1,
  }
}

function sizes({ filters }: Pick<BinanceMarket, 'filters'>) {
  const {
    stepSize = '1',
    minQty = '0',
    maxQty = '0',
  } = rule(filters, 'LOT_SIZE')
  return { step: plain(stepSize), min: plain(minQty), max: plain(maxQty) }
}

const LEVELS = 1000
const bookOf = (symbol: string, levels: number, weight: number) =>
  get(
    `/api/v3/depth?${named(symbol)}&limit=${levels}`,
    weight,
    wholeBook(levels),
  )
const priceOf = (symbol: string) =>
  get(`/api/v3/ticker/24hr?${named(symbol)}`, 2, day)
const lastTrades = (symbol: string) =>
  get(`/api/v3/aggTrades?${named(symbol)}&limit=100`, 4, (all) =>
    all.map(trade),
  )

export const binance: ExchangeFile = {
  id: 'binance',
  name: 'Binance',
  kinds: ['spot'],
  rest: (where) =>
    where.paper
      ? 'https://demo-api.binance.com'
      : isUs(where)
        ? 'https://api.binance.us'
        : 'https://api.binance.com',
  budget: { weight: 6_000, perMs: 60_000 },

  sockets: {
    // Port 9443, which its manual names first, is closed in many offices.
    prices: priceSocket((where) =>
      where.paper
        ? 'wss://demo-stream.binance.com/stream'
        : isUs(where)
          ? 'wss://stream.binance.us/stream'
          : 'wss://stream.binance.com/stream',
    ),
    account: accountSocket,
  },

  refusal,

  // One that is only halted is still a market, and may have orders of ours.
  markets: () =>
    ['TRADING', 'HALT'].map((status) =>
      get(
        `/api/v3/exchangeInfo?permissions=SPOT&showPermissionSets=false&symbolStatus=${status}`,
        20,
        ({ symbols }) => symbols.map(market),
      ),
    ),
  guess: (base, quote, settle) =>
    settle
      ? null
      : {
          id: `${base}${quote}`,
          kind: 'spot',
          base,
          quote,
          open: true,
          price: {},
          size: { step: '1' },
          contractSize: 1,
        },

  timeframes: TIMEFRAMES,
  candlesPerAsk: 1_000,
  writesQuiet: true,
  candles: ({ id }, every, { limit, before }) =>
    get(
      `/api/v3/klines?${named(id)}&interval=${TIMEFRAMES[every]}&limit=${limit}${before === null ? '' : `&endTime=${before - 1}`}`,
      2,
      (all) => all.map(candle),
    ),
  watchCandles: ({ id }, every) =>
    stream(id, `kline_${TIMEFRAMES[every]}`, 'prices'),

  ticker: ({ id }) => priceOf(id),
  tickers: () => ({
    asks: [get('/api/v3/ticker/24hr?symbolStatus=TRADING', 80, (all) => all)],
    read: ([all]: [Array<BinanceDay>]) =>
      all.map((raw) => ({ id: raw.symbol, ticker: day(raw) })),
  }),
  watchTicker: ({ id }) => ({
    ...stream(id, 'ticker', 'prices'),
    first: priceOf(id),
  }),

  trades: ({ id }) => lastTrades(id),
  watchTrades: ({ id }) => ({
    ...stream(id, 'aggTrade', 'prices'),
    first: lastTrades(id),
  }),

  book: ({ id }) => bookOf(id, LEVELS, 50),
  watchBook: ({ id }) => ({
    ...stream(id, 'depth@100ms', 'prices'),
    first: bookOf(id, 100, 5),
    whole: bookOf(id, LEVELS, 50),
  }),

  account: binanceAccount,
}
