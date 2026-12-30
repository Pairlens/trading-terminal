// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Kalshi, where people bet on questions.
 * Written from https://docs.kalshi.com
 *
 * What is not obvious about it:
 * - Everything is told for the Yes of a question. What No costs is what is
 *   missing to 1, its book is the other half of the same one, and a trade is a
 *   purchase of the one or of the other.
 * - It streams to nobody without a key, and wants that in the header of the
 *   connection, which no web page can send. So it is asked again and again.
 * - What was settled some weeks ago is in an archive at other addresses, and
 *   the ones for today leave it out without a word.
 * - Candles are named by their end, and the days end at midnight in New York. A
 *   candle without a trade only says what the last one before it cost, and some
 *   of them are missing.
 * - The question of a market is often the same for all of an event, and only
 *   its answer tells one from the other.
 * - What there is to bet on can be searched where its own page does it, which
 *   its manual does not tell of. There a few markets come with each event, and
 *   without their rules.
 * - Its price step may change along the way: fine near 0 and 1, wider between.
 */

import { compare, decimal } from '../core/decimal'
import { SPAN_MS } from '../format'
import { kalshiAccount } from './kalshi-account'
import {
  above0,
  noOf,
  orElse,
  otherPrice,
  plain,
  readsAt,
  refusal,
  withoutNo,
} from './kalshi-shared'
import type { Ask, Asks, ExchangeFile, Page } from '../format'
import type {
  Candle,
  EventsWanted,
  Level,
  Market,
  PredictionEvent,
  PredictionMarket,
  PredictionPrice,
  PriceRule,
  Timeframe,
  Trade,
} from '../types'

/** What the search and the rest of its API both say of a market. */
type Told = {
  ticker: string
  title: string
  /** The answer that a Yes is. */
  answer: string
  opensAt: string
  closesAt: string
  result: string
  last?: string
  dayAgo?: string
  bid?: string
  ask?: string
  volume?: string
}

type RawMarket = {
  ticker: string
  event_ticker: string
  title?: string
  yes_sub_title: string
  status: string
  open_time: string
  close_time: string
  result: string
  settlement_value_dollars?: string
  floor_strike?: number | null
  price_ranges: Array<{ start: string; end: string; step: string }>
  last_price_dollars: string
  previous_price_dollars: string
  yes_bid_dollars: string
  yes_ask_dollars: string
  volume_fp: string
  volume_24h_fp: string
  open_interest_fp: string
  rules_primary: string
  rules_secondary: string
}

type RawEvent = {
  event_ticker: string
  title: string
  category?: string
  mutually_exclusive: boolean
  markets?: Array<RawMarket>
}

/** An event as the search tells it. */
type Found = {
  event_ticker: string
  event_title: string
  category: string
  /** Contracts in the last while, by which its own page orders them. */
  recent_volume: number
  total_volume: number
  markets?: Array<{
    ticker: string
    title?: string
    yes_subtitle: string
    result: string
    open_ts: string
    close_ts: string
    /** Twice what was traded: a contract for its buyer and one for its seller. */
    volume: number
    last_price_dollars: string
    previous_price_dollars: string
    yes_bid_dollars: string
    yes_ask_dollars: string
  }>
}

type RawTrade = {
  trade_id: string
  count_fp: string
  yes_price_dollars: string
  no_price_dollars: string
  /** The answer that the one bought who took the price. */
  taker_outcome_side: 'yes' | 'no'
  created_time: string
}

type Prices<TEnding extends string> = Partial<
  Record<`${'open' | 'high' | 'low' | 'close' | 'previous'}${TEnding}`, string>
>
/** The archive leaves out how its numbers are written, all else is the same. */
type RawCandle = { end_period_ts: number } & (
  | { price: Prices<'_dollars'>; volume_fp: string; volume?: undefined }
  | { price: Prices<''>; volume: string }
)

type RawBook = {
  orderbook_fp: Record<
    'yes_dollars' | 'no_dollars',
    Array<[price: string, size: string]> | null
  >
}

const HOUR_MS = 3_600_000

// Markets

/** The steps of a price, the highest first, as they are for each answer. */
function ladders(
  raw: RawMarket['price_ranges'],
): Record<'yes' | 'no', PriceRule> {
  const yes = raw
    .map(({ start, step }) => ({ from: plain(start), step: plain(step) }))
    .sort((a, b) => compare(decimal(b.from), decimal(a.from)))
  const no = raw
    .map(({ end, step }) => ({ from: otherPrice(end), step: plain(step) }))
    .sort((a, b) => compare(decimal(b.from), decimal(a.from)))
  const rule = (ladder: typeof yes): PriceRule =>
    ladder.length === 1
      ? { step: ladder[0].step, below: '1' }
      : { ladder, below: '1' }
  return { yes: rule(yes), no: rule(no) }
}

const LONGEST_RULES = 4_000

/** "Will BTC be above it?" is only a question together with its answer. */
function question({ title, answer, ticker }: Told): string {
  if (!title) return answer || ticker
  return !answer || title.toLowerCase().includes(answer.toLowerCase())
    ? title
    : `${title} · ${answer}`
}

const tell = (raw: RawMarket): Told => ({
  ticker: raw.ticker,
  title: raw.title ?? '',
  answer: raw.yes_sub_title,
  opensAt: raw.open_time,
  closesAt: raw.close_time,
  result: raw.result,
  last: raw.last_price_dollars,
  dayAgo: raw.previous_price_dollars,
  bid: raw.yes_bid_dollars,
  ask: raw.yes_ask_dollars,
  volume: raw.volume_fp,
})

/** What a Yes paid. It may still change its mind before this. */
const paidBy = (raw: RawMarket): string | null =>
  raw.status !== 'finalized'
    ? null
    : raw.settlement_value_dollars
      ? plain(raw.settlement_value_dollars)
      : raw.result === 'yes'
        ? '1'
        : '0'

/** A moment it does not know comes as the year 1. */
function moment(text: string | null | undefined): number | null {
  const at = text ? Date.parse(text) : NaN
  return at > 0 ? at : null
}

/** Both answers, each with a market of its own. */
function pair(raw: RawMarket, isOld: boolean): [yes: Market, no: Market] {
  const price = ladders(raw.price_ranges)
  const paid = paidBy(raw)
  const make = (side: 'yes' | 'no', id: string): Market => ({
    id,
    kind: 'outcome',
    base: id,
    quote: 'USD',
    open: raw.status === 'active',
    price: price[side],
    size: { step: '0.01' },
    contractSize: 1,
    outcome: {
      label: side === 'yes' ? 'Yes' : 'No',
      question: question(tell(raw)),
      event: raw.event_ticker,
      endsAt: moment(raw.close_time),
      paid:
        paid === null ? null : Number(side === 'yes' ? paid : otherPrice(paid)),
    },
    own: {
      ticker: raw.ticker,
      side,
      opensAt: moment(raw.open_time) ?? 0,
      ...(isOld ? { isOld } : {}),
    },
  })
  return [make('yes', raw.ticker), make('no', noOf(raw.ticker))]
}

const pairs = (raw: Array<RawMarket>, isOld = false): Array<Market> =>
  raw.flatMap((each) => pair(each, isOld))

const tickerOf = ({ own }: Market): string => String(own?.ticker)
const isYes = ({ own }: Market): boolean => own?.side === 'yes'
const isOld = ({ own }: Market): boolean => own?.isOld === true

/** What a list costs it, whatever is in it. */
const LIST = 100
const FEW = 8
/** As many names as fit in one address. */
const NAMES = 100

const chunks = <T>(all: Array<T>, size: number): Array<Array<T>> =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, i) =>
    all.slice(i * size, (i + 1) * size),
  )

/** Of a few each by itself, which costs it less than a list. */
function named(tickers: Array<string>): Asks<Array<Market>> {
  const asks: Array<Ask<Array<Market>>> =
    tickers.length <= FEW
      ? tickers.map((ticker) => ({
          to: `/markets/${encodeURIComponent(ticker)}`,
          weight: 10,
          orElse: orElse([]),
          read: ({ market }) => pairs([market]),
        }))
      : chunks(tickers, NAMES).map((some) => ({
          to: `/markets?limit=1000&tickers=${some.map(encodeURIComponent).join()}`,
          weight: LIST,
          read: ({ markets }) => pairs(markets),
        }))
  return { asks, read: (answers: Array<Array<Market>>) => answers.flat() }
}

const archived = (query: string): Ask<Array<RawMarket>> => ({
  to: `/historical/markets?limit=1000&${query}`,
  weight: LIST,
  read: ({ markets }) => markets,
})

const unique = <T>(all: Array<T>): Array<T> => [...new Set(all)]

// Events

const number = (text: string | null | undefined): number | null =>
  text ? Number(text) : null

/** A price somebody pays or asks. 0 and 1 are what it says for nobody. */
const quoted = (text: string | null | undefined): string | null => {
  const price = above0(text)
  return price === null || Number(price) >= 1 ? null : price
}

const other = (price: string | null): string | null =>
  price === null ? null : otherPrice(price)

function outcomes(
  told: Told,
  paid: string | null,
  isOpen: boolean,
): Array<PredictionPrice> {
  const last = quoted(told.last)
  const dayAgo = quoted(told.dayAgo)
  const [bid, ask] = [quoted(told.bid), quoted(told.ask)]
  const change =
    isOpen && last && dayAgo
      ? (Number(last) * 1e6 - Number(dayAgo) * 1e6) / 1e6
      : null
  const price = paid ?? last
  const rounded = (value: number | null): number | null =>
    // Adding 0 takes the sign off a minus 0.
    value === null ? null : Number(value.toFixed(6)) + 0
  return [
    {
      id: told.ticker,
      name: told.ticker,
      label: 'Yes',
      price: number(price),
      bid: number(bid),
      ask: number(ask),
      change24h: rounded(change),
    },
    {
      id: noOf(told.ticker),
      name: noOf(told.ticker),
      label: 'No',
      price: number(other(price)),
      bid: number(other(ask)),
      ask: number(other(bid)),
      change24h: rounded(change === null ? null : -change),
    },
  ]
}

function told(
  market: Told,
  paid: string | null,
  state: PredictionMarket['state'],
): PredictionMarket {
  return {
    id: market.ticker,
    question: question(market),
    shortName: market.answer || null,
    picture: null,
    rules: null,
    source: null,
    strike: null,
    outcomes: outcomes(market, paid, state === 'open'),
    state,
    opensAt: moment(market.opensAt),
    endsAt: moment(market.closesAt),
    startsAt: null,
    measuresFrom: null,
    volume: number(market.volume),
    worth: null,
    volume24h: null,
    worth24h: null,
    liquidity: null,
    openInterest: null,
  }
}

const OVER = ['closed', 'determined', 'disputed', 'amended']

function market(raw: RawMarket): PredictionMarket {
  const paid = paidBy(raw)
  const state = paid !== null ? 'settled' : 'open'
  const rules = [raw.rules_primary, raw.rules_secondary]
    .filter(Boolean)
    .join('\n\n')
  return {
    ...told(tell(raw), paid, OVER.includes(raw.status) ? 'closed' : state),
    rules: rules && rules.length <= LONGEST_RULES ? rules : null,
    strike: raw.floor_strike ?? null,
    volume24h: number(raw.volume_24h_fp),
    openInterest: number(raw.open_interest_fp),
  }
}

/** The last of its questions to end, and all contracts together. */
function sums(markets: Array<PredictionMarket>) {
  const ends = markets.flatMap(({ endsAt }) => endsAt ?? [])
  const volumes = markets.flatMap(({ volume }) => volume ?? [])
  return {
    endsAt: ends.length > 0 ? Math.max(...ends) : null,
    volume:
      volumes.length > 0
        ? Number(volumes.reduce((sum, each) => sum + each, 0).toFixed(2))
        : null,
  }
}

function event(raw: RawEvent): PredictionEvent {
  const markets = (raw.markets ?? []).map(market)
  return {
    id: raw.event_ticker,
    title: raw.title,
    category: raw.category || null,
    tags: [],
    picture: null,
    markets,
    oneWinner: raw.mutually_exclusive,
    ...sums(markets),
    worth: null,
    liquidity: null,
  }
}

function found(raw: Found): PredictionEvent {
  const markets = (raw.markets ?? []).map((each) =>
    told(
      {
        ticker: each.ticker,
        title: each.title || raw.event_title,
        answer: each.yes_subtitle,
        opensAt: each.open_ts,
        closesAt: each.close_ts,
        result: each.result,
        last: each.last_price_dollars,
        dayAgo: each.previous_price_dollars,
        bid: each.yes_bid_dollars,
        ask: each.yes_ask_dollars,
        volume: String(each.volume / 2),
      },
      null,
      each.result ? 'closed' : 'open',
    ),
  )
  return {
    id: raw.event_ticker,
    title: raw.event_title,
    category: raw.category || null,
    tags: [],
    picture: null,
    markets,
    oneWinner: false,
    ...sums(markets),
    volume: raw.total_volume,
    worth: null,
    liquidity: null,
  }
}

const SEARCH = 'https://api.elections.kalshi.com/v1/search/series'
/** The words it files its questions under. */
const CATEGORIES = [
  'Sports',
  'Elections',
  'Crypto',
  'Economics',
  'Politics',
  'Entertainment',
  'Financials',
  'Climate and Weather',
  'Companies',
  'Commodities',
  'Science and Technology',
  'Mentions',
  'Health',
  'World',
  'Social',
  'Transportation',
]

const search = (
  about: Record<string, string>,
  size: number,
): Ask<Array<Found>> => ({
  to: `${SEARCH}?${new URLSearchParams({ ...about, page_size: String(size), status: 'open' })}`,
  weight: 10,
  read: ({ current_page: all }: { current_page: Array<Found> }) =>
    all.filter(({ markets }) => markets && markets.length > 0),
})

/**
 * The best of each category, then the second best of each. One category trades
 * more than the others together, and would be all there is to see.
 */
function mixed(pages: Array<Array<Found> | null>): Array<Found> {
  const seen = new Set<string>()
  const rows = Math.max(0, ...pages.map((page) => page?.length ?? 0))
  return Array.from({ length: rows }, (_, row) =>
    pages
      .flatMap((page) => page?.[row] ?? [])
      .sort((a, b) => b.recent_volume - a.recent_volume),
  )
    .flat()
    .filter(({ event_ticker: id }) => !seen.has(id) && seen.add(id))
}

function events(
  wanted: EventsWanted,
  limit: number,
): Asks<Array<PredictionEvent>> {
  if ('id' in wanted) {
    const id = encodeURIComponent(wanted.id)
    return {
      asks: [
        {
          to: `/events/${id}?with_nested_markets=true`,
          weight: 10,
          orElse: orElse(null),
          read: (answer: { event: RawEvent }) => answer.event,
        },
      ],
      // One that is over keeps its name here and its markets in the archive.
      more: ([there]: [RawEvent | null]) =>
        there && !there.markets?.length ? [archived(`event_ticker=${id}`)] : [],
      read: ([there, old]: [RawEvent | null, Array<RawMarket>?]) =>
        there ? [event(old ? { ...there, markets: old } : there)] : [],
    }
  }
  if ('series' in wanted) {
    const query = new URLSearchParams({
      series_ticker: wanted.series,
      status: 'open',
      with_nested_markets: 'true',
      limit: String(limit),
    })
    return {
      asks: [
        {
          to: `/events?${query}`,
          weight: LIST,
          read: (answer: { events: Array<RawEvent> }) => answer.events,
        },
      ],
      read: ([all]: [Array<RawEvent>]) =>
        all.filter(({ markets }) => markets?.length).map(event),
    }
  }
  const one = 'busy' in wanted ? null : wanted
  if (one) {
    return {
      asks: [
        search(
          'text' in one ? { query: one.text } : { category: one.category },
          limit,
        ),
      ],
      read: ([all]: [Array<Found>]) => all.slice(0, limit).map(found),
    }
  }
  const each = Math.min(10, Math.max(2, Math.ceil(limit / CATEGORIES.length)))
  return {
    asks: CATEGORIES.map((category) => search({ category }, each)),
    evenSome: true,
    read: (pages: Array<Array<Found> | null>) =>
      mixed(pages).slice(0, limit).map(found),
  }
}

// Prices

/** What its candle says, for the answer that was asked about. */
function candle(
  raw: RawCandle,
  span: number,
  isForYes: boolean,
): Candle | null {
  const { price } = raw
  const said = (name: 'open' | 'high' | 'low' | 'close' | 'previous') =>
    'volume_fp' in raw && raw.volume_fp !== undefined
      ? (price as Prices<'_dollars'>)[`${name}_dollars`]
      : (price as Prices<''>)[name]
  const before = said('previous')
  const at = (text: string | null | undefined): number | null => {
    const known = text ?? before
    if (known === null || known === undefined) return null
    return Number(isForYes ? known : otherPrice(known))
  }
  const [open, high, low, close] = [
    said('open'),
    said(isForYes ? 'high' : 'low'),
    said(isForYes ? 'low' : 'high'),
    said('close'),
  ].map(at)
  if (open === null || high === null || low === null || close === null) {
    return null
  }
  return {
    ts: raw.end_period_ts * 1_000 - span,
    open,
    high,
    low,
    close,
    // The candle it puts in front has no trade in it, and yet the volume of the
    // last one that had.
    volume: said('open') ? Number(raw.volume ?? raw.volume_fp) : 0,
  }
}

const MINUTES: Partial<Record<Timeframe, string>> = {
  '1m': '1',
  '1h': '60',
  '1d': '1440',
}

function candles(
  which: Market,
  timeframe: Timeframe,
  { limit, before }: Page,
): Ask<Array<Candle>> | null {
  const span = SPAN_MS[timeframe]
  const opensAt = Number(which.own?.opensAt ?? 0)
  if (before !== null && before <= opensAt) return null
  const { endsAt = null } = which.outcome ?? {}
  const last = Math.min(Date.now(), endsAt ?? Infinity) + span
  // In spring a day in New York is an hour short, and ends later than we think.
  const end = Math.min(
    last,
    before === null ? last : before + (timeframe === '1d' ? HOUR_MS : 0),
  )
  const query = new URLSearchParams({
    start_ts: String(Math.floor((end - limit * span) / 1_000) + 1),
    end_ts: String(Math.floor(end / 1_000)),
    period_interval: MINUTES[timeframe] ?? '',
  })
  const ticker = encodeURIComponent(tickerOf(which))
  const read = (all: Array<RawCandle>): Array<Candle> => {
    const bars = all.flatMap((raw) => candle(raw, span, isYes(which)) ?? [])
    // What it puts in front to begin with may be of a candle that is there.
    return [...new Map(bars.map((bar) => [bar.ts, bar])).values()].filter(
      ({ ts }) => before === null || ts < before,
    )
  }
  if (isOld(which)) {
    return {
      to: `/historical/markets/${ticker}/candlesticks?${query}`,
      weight: 50,
      orElse: orElse([]),
      read: ({ candlesticks }) => read(candlesticks),
    }
  }
  // Without it nobody knows what a question costs that nobody traded today.
  if (before === null) query.set('include_latest_before_start', 'true')
  return {
    to: `/markets/candlesticks?market_tickers=${ticker}&${query}`,
    weight: 50,
    read: ({ markets: [one] }) => read(one?.candlesticks ?? []),
  }
}

function trade(raw: RawTrade, isForYes: boolean): Trade {
  return {
    id: raw.trade_id,
    price: Number(isForYes ? raw.yes_price_dollars : raw.no_price_dollars),
    size: Number(raw.count_fp),
    side: (raw.taker_outcome_side === 'yes') === isForYes ? 'buy' : 'sell',
    ts: Date.parse(raw.created_time),
  }
}

const bids = (levels: RawBook['orderbook_fp']['yes_dollars']): Array<Level> =>
  (levels ?? []).map(([price, size]) => [Number(price), Number(size)])
/** Somebody who pays 0.4 for a No sells a Yes at 0.6. */
const asks = (levels: RawBook['orderbook_fp']['yes_dollars']): Array<Level> =>
  (levels ?? []).map(([price, size]) => [
    Number(otherPrice(price)),
    Number(size),
  ])

export const kalshi: ExchangeFile = {
  id: 'kalshi',
  name: 'Kalshi',
  kinds: ['outcome'],
  needsApp: true,
  rest: readsAt,
  // 200 a second for one address, and three times that when it was quiet.
  budget: { weight: 550, perMs: 3_000 },
  sockets: {},
  refusal,

  outcomes: {
    named: [
      (ids) => named(unique(ids.map((id) => withoutNo(id) ?? id))),
      // A question whose own name ends the way we call a No.
      (ids) => named(ids.filter((id) => withoutNo(id) !== null)),
      (ids) => ({
        asks: chunks(
          unique(ids.flatMap((id) => [withoutNo(id) ?? id, id])),
          NAMES,
        ).map((some) =>
          archived(`tickers=${some.map(encodeURIComponent).join()}`),
        ),
        read: (answers: Array<Array<RawMarket>>) => pairs(answers.flat(), true),
      }),
    ],
    events,
  },

  timeframes: MINUTES,
  candlesPerAsk: 1_000,
  pagesAreTime: true,
  candles,

  asksEveryMs: { candles: 5_000, ticker: 4_000, trades: 5_000, book: 4_000 },

  ticker: (which) => ({
    to: `${isOld(which) ? '/historical' : ''}/markets/${encodeURIComponent(tickerOf(which))}`,
    weight: 10,
    read: ({ market: raw }: { market: RawMarket }) => {
      const turned = (price: string | null): number | null =>
        number(isYes(which) ? price : other(price))
      const last = turned(above0(raw.last_price_dollars))
      const dayAgo = turned(above0(raw.previous_price_dollars))
      const [bid, ask] = [
        turned(quoted(raw.yes_bid_dollars)),
        turned(quoted(raw.yes_ask_dollars)),
      ]
      return {
        ...(last === null ? {} : { last }),
        bid: isYes(which) ? bid : ask,
        ask: isYes(which) ? ask : bid,
        volume24h: number(raw.volume_24h_fp),
        change24h:
          last === null || !dayAgo ? null : ((last - dayAgo) / dayAgo) * 100,
        openInterest: number(raw.open_interest_fp),
      }
    },
  }),

  trades: (which) => ({
    to: `${isOld(which) ? '/historical' : '/markets'}/trades?limit=100&ticker=${encodeURIComponent(tickerOf(which))}`,
    weight: 50,
    read: ({ trades }: { trades: Array<RawTrade> }) =>
      trades.map((raw) => trade(raw, isYes(which))),
  }),

  book: (which) =>
    isOld(which)
      ? // The archive has no books, and nothing waits there any more.
        {
          to: `/historical/markets/${encodeURIComponent(tickerOf(which))}`,
          weight: 10,
          read: () => ({ bids: [], asks: [], whole: true }),
        }
      : {
          to: `/markets/${encodeURIComponent(tickerOf(which))}/orderbook`,
          weight: 10,
          read: ({ orderbook_fp: book }: RawBook) => {
            const [mine, others] = isYes(which)
              ? [book.yes_dollars, book.no_dollars]
              : [book.no_dollars, book.yes_dollars]
            return { bids: bids(mine), asks: asks(others), whole: true }
          },
        },

  account: kalshiAccount,
}
