// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What can be traded on a market, so that nobody has to guess a pair. */
import {
  CCXT_FUTURES_VENUE_IDS,
  readCachedFuturesListings,
} from '@pairlens/plugins/ccxt-futures-connector/listings'
import { USD_PEGGED } from '@pairlens/shared/usd-pegged'
import { CliError } from '../output'
import type { PluginManager } from '@pairlens/plugin-system/manager'
import type {
  BulkTickersResponse,
  Instrument,
} from '@pairlens/shared/instrument-types'
import type { MarketFacts } from '../connector'

type Ask = { search?: string; limit: number }

export type PairRow = {
  pair: string
  /** Prediction markets: what the contract is about. */
  name?: string
  price?: number
  change24h?: number
  /** In the money the pair is priced in. */
  volume24h?: number
  /** Futures: coins in one contract. */
  contractSize?: number
}

/** `SOL` finds SOL-USD before JITOSOL-EUR, and both. */
const matching = (rows: Array<PairRow>, search?: string) => {
  const wanted = search?.toUpperCase().replaceAll('/', '-')
  if (wanted === undefined) return rows
  const has = rows.filter(({ pair }) => pair.toUpperCase().includes(wanted))
  const begins = ({ pair }: PairRow) =>
    pair.toUpperCase() === wanted || pair.toUpperCase().startsWith(`${wanted}-`)
  return [...has.filter(begins), ...has.filter((row) => !begins(row))]
}

async function futuresPairs(
  manager: PluginManager,
  market: string,
): Promise<Array<PairRow>> {
  // Any read loads the table of contracts, whatever comes of the read.
  const pair = 'BTC-USDT-USDT'
  let trouble: unknown
  await manager
    .execute(
      'market-data:history',
      { pair, timeframe: '1d', limit: 1 },
      { market, pair, timeframe: '1d' },
    )
    .catch((error: unknown) => {
      trouble = error
    })
  const [table] = await readCachedFuturesListings(
    CCXT_FUTURES_VENUE_IDS.filter(({ marketId }) => marketId === market),
  )
  if (table === undefined) {
    throw (
      trouble ?? new CliError('error', `${market} gave no list of contracts.`)
    )
  }
  return table.listings.map(({ symbol, contractSize }) => ({
    pair: symbol,
    ...(contractSize === undefined ? {} : { contractSize }),
  }))
}

/** Not every exchange says how much was traded, and these are the busy ones. */
const inDollars = ({ pair }: PairRow) =>
  USD_PEGGED.has(pair.slice(pair.lastIndexOf('-') + 1))

async function quotedPairs(
  manager: PluginManager,
  market: string,
): Promise<Array<PairRow>> {
  const { tickers } = (await manager.execute(
    'market-data:ticker-snapshot',
    {},
    { market },
  )) as BulkTickersResponse
  return tickers
    .map(({ symbol, price, change24h, volume24h }) => ({
      pair: symbol,
      price,
      change24h,
      ...(volume24h === undefined ? {} : { volume24h }),
    }))
    .sort(
      (a, b) =>
        (b.volume24h ?? 0) - (a.volume24h ?? 0) ||
        Number(inDollars(b)) - Number(inDollars(a)),
    )
}

async function outcomes(
  manager: PluginManager,
  market: string,
  { search, limit }: Ask,
): Promise<Array<PairRow>> {
  if (search === undefined) {
    throw new CliError(
      'usage',
      `${market} lists thousands of questions: say what to look for with --search.`,
    )
  }
  const { items } = (await manager.execute(
    'market-data:discovery:search',
    { query: search, limit },
    { market },
  )) as { items: Array<Instrument> }
  return items.map(({ symbol, name }) => ({ pair: symbol, name }))
}

export async function pairs(
  manager: PluginManager,
  { market, name, kind }: MarketFacts,
  ask: Ask,
): Promise<Array<PairRow>> {
  if (kind === 'predictions') return outcomes(manager, market, ask)
  if (market === 'bitvavo') {
    throw new CliError('error', `${name} has no list of pairs with prices.`)
  }
  const rows =
    kind === 'futures'
      ? await futuresPairs(manager, market)
      : await quotedPairs(manager, market)
  return matching(rows, ask.search).slice(0, ask.limit)
}
