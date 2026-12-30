// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What there is to bet on, for an exchange of our own library: the events of
 * the board (`market-data:events`), their outcomes as rows for the pair picker
 * (`market-data:discovery:search`), and the crypto windows that open again and
 * again.
 */

import { isExchangeError } from '@pairlens/fast-exchange-connectors'
import {
  categoryFromTags,
  isCanonicalPredictionCategory,
  normalizePredictionCategory,
  predictionCategoryScope,
} from '../prediction-connector/categories'
import {
  UPDOWN_SERIES_LIMIT,
  openWindows,
  sideOf,
} from '../prediction-connector/crypto-updown'
import type {
  EventsWanted,
  Exchange,
  PredictionEvent,
  PredictionMarket,
  PredictionPrice,
} from '@pairlens/fast-exchange-connectors'
import type {
  InstrumentPage,
  PredictionEventSummary,
  PredictionEventsQuery,
  PredictionEventsResponse,
  PredictionInstrument,
  PredictionMarketSummary,
  PredictionOutcomeSummary,
  PredictionUpDown,
  PredictionUpDownLeg,
} from '@pairlens/shared/instrument-types'

const EVENTS = 40
const ROWS = 50
const MOST = 200

/**
 * Questions about one coin that come again and again: is it higher at the end
 * than it was at the start?
 */
export type UpDownSeries = {
  asset: string
  /**
   * What to quote next to the odds. No exchange lists what these are settled
   * on, so this is the pair that stays closest to it.
   */
  spotPair: string
  horizon: PredictionUpDown['horizon']
  settlementSource: string
  /** The exchange's own name for it. */
  series: string
  windowMs: number
}

export type PredictionReads = {
  events: (query: PredictionEventsQuery) => Promise<PredictionEventsResponse>
  search: (query: string, limit?: number) => Promise<InstrumentPage>
}

/** A key of the answer, only when there is something to say. */
const say = <TKey extends string, TValue>(
  key: TKey,
  value: TValue | null | undefined,
) =>
  (value === null || value === undefined || value === ''
    ? {}
    : { [key]: value }) as { [K in TKey]?: TValue }

const atMost = (wanted: number | undefined, otherwise: number): number =>
  wanted !== undefined && wanted >= 1
    ? Math.min(Math.floor(wanted), MOST)
    : otherwise

// The library's shapes as the terminal's

const outcomeOf = (said: PredictionPrice): PredictionOutcomeSummary => ({
  pairKey: said.id,
  label: said.label,
  ...say('price', said.price),
  ...say('bid', said.bid),
  ...say('ask', said.ask),
  ...say('change24h', said.change24h),
})

const STATUS = { open: 'open', closed: 'closed', settled: 'resolved' } as const

const marketOf = (said: PredictionMarket): PredictionMarketSummary => ({
  id: said.id,
  title: said.question,
  ...say('shortTitle', said.shortName),
  ...say('imageUrl', said.picture),
  ...say('rules', said.rules),
  outcomes: said.outcomes.map(outcomeOf),
  ...say('volume', said.worth ?? said.volume),
  ...say('liquidity', said.liquidity),
  ...say('openInterest', said.openInterest),
  ...say('endMs', said.endsAt),
  ...say('createdMs', said.opensAt),
  ...say('startsMs', said.startsAt),
  // Only in money. A day's count of contracts says little next to it.
  ...say('volume24h', said.worth24h),
  status: STATUS[said.state],
})

const eventOf = (
  said: PredictionEvent,
  market: string,
): PredictionEventSummary => ({
  id: said.id,
  market,
  title: said.title,
  ...say(
    'category',
    normalizePredictionCategory(said.category ?? '') ||
      categoryFromTags(said.tags),
  ),
  ...say('imageUrl', said.picture),
  markets: said.markets.map(marketOf),
  ...say('volume', said.worth ?? said.volume),
  ...say('liquidity', said.liquidity),
  ...say('endMs', said.endsAt),
  ...(said.oneWinner ? { exclusive: true } : {}),
})

/** One answer as a row that can be opened. The answer is always in its name. */
const rowOf = (
  event: PredictionEventSummary,
  market: PredictionMarketSummary,
  outcome: PredictionOutcomeSummary,
  collateral: string,
  rank: number,
): PredictionInstrument => ({
  id: `${event.market}:${outcome.pairKey}`,
  kind: 'prediction',
  market: event.market,
  symbol: outcome.pairKey,
  name: `${market.title} - ${outcome.label}`,
  base: collateral,
  quote: collateral,
  assetClass: 'prediction',
  // These are of coins, and a question about the Fed is none of them.
  categories: [],
  rank,
  featured: false,
  predictionMarketId: market.id,
  outcome: outcome.label,
  ...say('shortTitle', market.shortTitle),
  eventId: event.id,
  eventTitle: event.title,
  ...say('endMs', market.endMs),
  ...say('status', market.status),
})

// Up or down

function legOf(outcome: PredictionOutcomeSummary): PredictionUpDownLeg {
  const { pairKey, label, price, bid, ask } = outcome
  const between =
    bid === undefined || ask === undefined ? undefined : (bid + ask) / 2
  return {
    pairKey,
    label,
    ...say('price', price ?? between),
    ...say('bid', bid),
    ...say('ask', ask),
  }
}

/** Null for what is no such window: more than one question, or no number yet. */
function upDownOf(
  event: PredictionEvent,
  series: UpDownSeries,
): PredictionUpDown | null {
  const [market] = event.markets
  if (event.markets.length !== 1 || market.outcomes.length !== 2) return null
  const { strike, endsAt, opensAt } = market
  // 0 is what an exchange says before it knows.
  if (!strike || strike < 0 || endsAt === null) return null
  const [first, second] = market.outcomes.map(outcomeOf)
  const [up, down] =
    sideOf(first.label) === 'down' ? [second, first] : [first, second]
  return {
    asset: series.asset,
    spotPair: series.spotPair,
    settlementSource: series.settlementSource,
    horizon: series.horizon,
    opensMs: opensAt ?? endsAt - series.windowMs,
    closesMs: endsAt,
    referencePrice: strike,
    referenceBasis: 'venue',
    referenceExact: true,
    marketId: market.id,
    up: legOf(up),
    down: legOf(down),
  }
}

// What the terminal asks

/**
 * In the exchange's own words. A category it has no word for is left to
 * whoever reads the list, and one we do not know goes out as it is.
 */
function wantedBy(
  { query, category }: PredictionEventsQuery,
  exchange: string,
): EventsWanted {
  const text = query?.trim()
  if (text) return { text }
  const about = category?.trim()
  if (!about) return { busy: true }
  const itsWord = predictionCategoryScope(exchange, about)?.category
  if (itsWord) return { category: itsWord }
  return isCanonicalPredictionCategory(about)
    ? { busy: true }
    : { category: about }
}

export function createPredictionReads(
  exchange: Exchange,
  {
    marketId,
    collateral,
    upDown,
  }: {
    marketId: string
    collateral: string
    upDown: Array<UpDownSeries>
  },
): PredictionReads {
  const answer = (
    events: Array<PredictionEventSummary>,
  ): PredictionEventsResponse => ({ market: marketId, events, ts: Date.now() })

  /** Links and alerts may name an answer instead of the event it is in. */
  const byId = async (id: string): Promise<Array<PredictionEvent>> => {
    const found = await exchange.events({ id }, 1)
    if (found.length > 0) return found
    try {
      const { outcome } = await exchange.market({ outcome: id.toUpperCase() })
      return outcome?.event ? exchange.events({ id: outcome.event }, 1) : []
    } catch (error) {
      if (isExchangeError(error) && error.kind === 'unlisted') return []
      throw error
    }
  }

  /** One coin that does not answer is missing. None that does is an error. */
  const windows = async (): Promise<Array<PredictionEventSummary>> => {
    const all = await Promise.allSettled(
      upDown.map(({ series }) =>
        exchange.events({ series }, UPDOWN_SERIES_LIMIT),
      ),
    )
    const [first] = all
    if (
      first?.status === 'rejected' &&
      all.every(({ status }) => status === 'rejected')
    ) {
      throw first.reason
    }
    const events = all.flatMap((each, i) =>
      each.status === 'rejected'
        ? []
        : each.value.flatMap((event) => {
            const window = upDownOf(event, upDown[i])
            return window
              ? [{ ...eventOf(event, marketId), upDown: window }]
              : []
          }),
    )
    return openWindows(events, Date.now())
  }

  const events: PredictionReads['events'] = async (query) => {
    if (query.preset === 'crypto-updown') return answer(await windows())
    const id = query.eventId?.trim()
    const wanted = wantedBy(query, exchange.id)
    const found = id
      ? await byId(id)
      : await exchange.events(wanted, atMost(query.limit, EVENTS))
    // Something is always busy. Nothing at all is an answer we misread.
    if (!id && 'busy' in wanted && found.length === 0) {
      throw new Error(`${exchange.name} answered with no events`)
    }
    return answer(found.map((event) => eventOf(event, marketId)))
  }

  return {
    events,
    search: async (query, limit) => {
      if (query.trim() === '') return { items: [], total: 0, hasMore: false }
      const most = atMost(limit, ROWS)
      const found = await events({ query, limit: most })
      // They come the busiest first, and that is their rank.
      const rows = found.events.flatMap((event) =>
        event.markets.flatMap((market) =>
          market.outcomes.map((each) => [event, market, each] as const),
        ),
      )
      const items = rows
        .slice(0, most)
        .map((row, i) => rowOf(...row, collateral, i + 1))
      return { items, total: items.length, hasMore: rows.length > most }
    },
  }
}
