// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Polymarket, where people bet on questions.
 * Written from https://docs.polymarket.com
 *
 * What is not obvious about it:
 * - Each answer to a question has a number of its own, and both share one book:
 *   who sells one at 0.6 buys the other at 0.4. So a trade of either is a trade
 *   of both, and it streams changes of the two books together.
 * - The price it shows is the middle of the best bid and ask, whether anybody
 *   traded or not, and its history is of that too. There are no candles, only
 *   that price every so often: each minute for a week back, and further apart
 *   the older it is. The last few of them are always missing.
 * - It has two kinds of question. The newer ones (`version` 'v2') call the
 *   numbers of their answers positions and the older ones tokens. All of its API
 *   takes both, and only an order is another one.
 * - What there is to bet on comes from one address, prices from another and what
 *   happened from a third. The first gives the same answer for five minutes to
 *   whoever asks the same.
 * - The first thing said on a stream is another message than the ones after it,
 *   and what somebody asks for a second time is not told again.
 */

import { SPAN_MS } from '../format'
import { accountSocket, polymarketAccount } from './polymarket-account'
import {
  CLOB,
  DATA,
  GAMMA,
  USDC,
  listOf,
  otherPrice,
  refusal,
} from './polymarket-shared'
import type {
  Ask,
  Asks,
  BookNews,
  ExchangeFile,
  Line,
  News,
  Page,
  TickerNews,
  Topic,
} from '../format'
import type {
  Candle,
  EventsWanted,
  Level,
  Market,
  PredictionEvent,
  PredictionMarket,
  Side,
  Timeframe,
  Trade,
} from '../types'

type RawMarket = {
  conditionId: string
  slug: string
  question?: string
  /** Tells it from the others of its event. */
  groupItemTitle?: string
  description?: string
  icon?: string
  image?: string
  /** Where the answer is read. */
  resolutionSource?: string
  /** Three lists written as text, one entry for each answer. */
  outcomes: string
  outcomePrices?: string
  clobTokenIds?: string
  /** What the answers of a newer question are called. */
  positionIds?: Array<string>
  version?: string
  negRisk?: boolean
  active?: boolean
  closed?: boolean
  acceptingOrders?: boolean
  enableOrderBook?: boolean
  /** How far the word about the answer has come. The older ones have the second. */
  resolutionStatus?: string
  umaResolutionStatus?: string
  orderPriceMinTickSize?: number
  orderMinSize?: number
  createdAt?: string
  startDate?: string
  endDate?: string
  closedTime?: string
  gameStartTime?: string
  /** When the hour or the day begins that it measures. */
  eventStartTime?: string
  volume?: string
  volume24hr?: number
  liquidity?: string
  /** Of the first answer, like the two below. Left out when nobody bids. */
  bestBid?: number
  bestAsk?: number
  oneDayPriceChange?: number
  events?: Array<RawEvent>
}

type RawEvent = {
  id: string
  slug: string
  title: string
  category?: string
  tags?: Array<{ label: string }>
  icon?: string
  image?: string
  /** Only one of its questions ends in a yes. */
  negRisk?: boolean
  endDate?: string
  /** Of a game: whether it has been played. */
  ended?: boolean
  volume?: number
  liquidity?: number
  eventMetadata?: { priceToBeat?: number } | null
  markets?: Array<RawMarket>
}

type RawPoint = {
  timestamp: number
  price: number
  /** 0 for the last one, which is of the moment it says and of no round one. */
  resolution_seconds: number
}
type RawPoints = { data: Array<RawPoint> }

type RawTrade = {
  token_id: string
  side: 'BUY' | 'SELL'
  price: number
  size: number
  timestamp: number
  transaction_hash: string
}

type RawLevel = { price: string; size: string }
type RawBook = {
  asset_id: string
  timestamp: string
  bids: Array<RawLevel>
  asks: Array<RawLevel>
  epoch?: string
  seq?: number
}
type RawChange = {
  asset_id: string
  price: string
  size: string
  side: 'BUY' | 'SELL'
  best_bid?: string
  best_ask?: string
  epoch?: string
  seq?: number
}

type Frame =
  | ({ event_type: 'book' } & RawBook)
  | {
      event_type: 'price_change'
      timestamp: string
      price_changes: Array<RawChange>
    }
  | {
      event_type: 'last_trade_price'
      asset_id: string
      price: string
      size: string
      side: 'BUY' | 'SELL'
      timestamp: string
    }
  | { event_type: 'other' }

// Markets

const number = (raw: string | number | undefined): number | null =>
  raw === undefined || raw === '' ? null : Number(raw)

/** "2026-12-30 03:30:00+00" is how some of its moments look. */
function moment(text: string | undefined): number | null {
  const at = Date.parse(
    (text ?? '').replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'),
  )
  return Number.isFinite(at) ? at : null
}

const idsOf = (raw: RawMarket): Array<string> =>
  raw.positionIds?.length ? raw.positionIds : listOf(raw.clobTokenIds)

const isPending = (raw: RawMarket): boolean =>
  /propos|disput|request|pending/i.test(
    raw.resolutionStatus ?? raw.umaResolutionStatus ?? '',
  )

function stateOf(raw: RawMarket): PredictionMarket['state'] {
  if (raw.closed) return isPending(raw) ? 'closed' : 'settled'
  return raw.acceptingOrders === false ? 'closed' : 'open'
}

/** What it is said to be worth is not exactly 1 or 0 for a while. */
const settledAt = (price: number): number =>
  price >= 0.99 ? 1 : price <= 0.01 ? 0 : price

/** What each answer costs, and what it paid once that is known. */
function pricesOf(raw: RawMarket): Array<number | null> {
  const isSettled = stateOf(raw) === 'settled'
  return listOf(raw.outcomePrices).map((text) => {
    const price = Number(text)
    return isSettled ? settledAt(price) : price
  })
}

/** A price somebody pays or asks. 0 and 1 are what it says for nobody. */
const quoted = (price: string | number | undefined): number | null =>
  Number(price) > 0 && Number(price) < 1 ? Number(price) : null

const flip = (price: number | null): number | null =>
  price === null ? null : otherPrice(price)

/** What somebody pays and asks for the one or the other answer. */
function quotes(
  raw: RawMarket,
  index: number,
): { bid: number | null; ask: number | null } {
  if (stateOf(raw) !== 'open') return { bid: null, ask: null }
  const [bid, ask] = [quoted(raw.bestBid), quoted(raw.bestAsk)]
  if (index === 0) return { bid, ask }
  return index === 1 ? { bid: flip(ask), ask: flip(bid) } : NOBODY
}
const NOBODY = { bid: null, ask: null }

function changeOf(raw: RawMarket, index: number): number | null {
  const { oneDayPriceChange: change } = raw
  if (change === undefined || stateOf(raw) !== 'open' || index > 1) return null
  // Adding 0 takes the sign off a minus 0.
  return (index === 0 ? change : -change) + 0
}

/** Its answers have only numbers there, so this is what people can read. */
const nameOf = (event: string, market: string, label: string): string =>
  `${event}/${market}/${label}`

const DEFAULT_STEP = 0.01

/** Every answer of a question, each with a market of its own. */
function answers(raw: RawMarket, event = raw.events?.[0]): Array<Market> {
  const ids = idsOf(raw)
  const prices = pricesOf(raw)
  const state = stateOf(raw)
  const closedAt = raw.closed
    ? (moment(raw.closedTime) ?? moment(raw.endDate))
    : null
  return listOf(raw.outcomes).flatMap((label, index) => {
    const id = ids.at(index)
    if (!id) return []
    return {
      id,
      kind: 'outcome',
      base: nameOf(event?.slug ?? '', raw.slug, label),
      quote: USDC,
      open: state === 'open' && raw.enableOrderBook !== false,
      price: {
        step: String(raw.orderPriceMinTickSize ?? DEFAULT_STEP),
        below: '1',
      },
      size: {
        step: '0.01',
        ...(raw.orderMinSize ? { min: String(raw.orderMinSize) } : {}),
      },
      contractSize: 1,
      outcome: {
        label,
        question: raw.question || raw.groupItemTitle || raw.slug,
        event: event?.id ?? null,
        endsAt: moment(raw.endDate),
        paid: state === 'settled' ? (prices[index] ?? null) : null,
      },
      own: {
        index,
        question: raw.conditionId,
        // The one other answer, which every one of its questions has so far.
        ...(ids.length === 2 ? { other: ids[1 - index] } : {}),
        isNewer: raw.version === 'v2',
        oneWinner: raw.negRisk === true,
        beganAt: moment(raw.createdAt) ?? moment(raw.startDate) ?? 0,
        ...(closedAt === null ? {} : { closedAt }),
      },
    }
  })
}

const otherOf = ({ own }: Market): string | null =>
  typeof own?.other === 'string' ? own.other : null

/** As many names as fit in one address. */
const NAMES = 40

const chunks = <T>(all: Array<T>, size: number): Array<Array<T>> =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, i) =>
    all.slice(i * size, (i + 1) * size),
  )

const byAnswer = <T>(
  ids: Array<string>,
  read: (all: Array<RawMarket>) => T,
): Ask<T> => ({
  to: `${GAMMA}/markets?${new URLSearchParams([
    ...ids.map((id) => ['clob_token_ids', id]),
    // One that is over is left out otherwise, without a word.
    ['closed', 'any'],
    ['limit', '100'],
  ])}`,
  weight: 4,
  read,
})

function named(ids: Array<string>): Asks<Array<Market>> {
  // Another exchange's name would be a mistake to it, and all is refused then.
  const known = ids.filter((id) => /^\d+$/.test(id))
  return {
    asks: chunks(known, NAMES).map((some) =>
      byAnswer(some, (all) => all.flatMap((raw) => answers(raw))),
    ),
    read: (all: Array<Array<Market>>) => all.flat(),
  }
}

// Events

const LONGEST_RULES = 4_000

/**
 * The end of a game is often the moment it begins. Once it is being played
 * nobody knows when it ends, and it is traded all the same.
 */
function endOf(end?: string, start?: string): number | null {
  const at = moment(end)
  const from = moment(start)
  if (at === null || from === null || at > from) return at
  return from > Date.now() ? at : null
}

function market(raw: RawMarket, event: RawEvent): PredictionMarket {
  const ids = idsOf(raw)
  const prices = pricesOf(raw)
  const strike = event.eventMetadata?.priceToBeat ?? 0
  const rules = raw.description?.trim() ?? ''
  return {
    id: raw.conditionId,
    question: raw.question || raw.groupItemTitle || event.title,
    shortName: raw.groupItemTitle || null,
    picture: raw.icon || raw.image || null,
    rules: rules && rules.length <= LONGEST_RULES ? rules : null,
    source: raw.resolutionSource || null,
    strike: strike > 0 ? strike : null,
    outcomes: listOf(raw.outcomes).flatMap((label, index) => {
      const id = ids.at(index)
      if (!id) return []
      return {
        id,
        name: nameOf(event.slug, raw.slug, label),
        label,
        price: prices[index] ?? null,
        ...quotes(raw, index),
        change24h: changeOf(raw, index),
      }
    }),
    state: stateOf(raw),
    opensAt: moment(raw.createdAt) ?? moment(raw.startDate),
    endsAt: endOf(raw.endDate, raw.gameStartTime),
    startsAt: moment(raw.gameStartTime),
    measuresFrom: moment(raw.eventStartTime),
    volume: null,
    worth: number(raw.volume),
    volume24h: null,
    worth24h: number(raw.volume24hr),
    liquidity: number(raw.liquidity),
    openInterest: null,
  }
}

function event(raw: RawEvent): PredictionEvent {
  const all = raw.markets ?? []
  // Some are there for later: "Another person", before anybody knows who.
  const some = all.filter(({ active, closed }) => active !== false || closed)
  return {
    id: raw.id,
    title: raw.title,
    category: raw.category || null,
    tags: (raw.tags ?? []).map(({ label }) => label),
    picture: raw.icon || raw.image || null,
    markets: (some.length > 0 ? some : all).map((each) => market(each, raw)),
    oneWinner: raw.negRisk === true,
    endsAt: endOf(raw.endDate, all.at(0)?.gameStartTime),
    volume: null,
    worth: number(raw.volume),
    liquidity: number(raw.liquidity),
  }
}

/** It stays on the lists for some hours after its last question was closed. */
const isOn = ({ markets = [] }: RawEvent): boolean =>
  markets.some(({ closed }) => !closed)

const HALF_MINUTE_MS = 30_000
const MOST_EVENTS = 100
/** For those that are over and still on the list. */
const SPARE_EVENTS = 15

/** A game that has been played has a question or two that pay hours later. */
const isPlayed = ({ ended }: RawEvent): boolean => ended === true

/** The best ones of those that are on. */
const list = (
  about: Record<string, string>,
  limit: number,
): Ask<Array<RawEvent>> => ({
  to: `${GAMMA}/events?${new URLSearchParams({
    active: 'true',
    closed: 'false',
    order: 'volume24hr',
    ascending: 'false',
    ...about,
    limit: String(Math.min(MOST_EVENTS, limit + SPARE_EVENTS)),
    // Whoever asks the same gets an answer that is up to five minutes old.
    _: String(Math.floor(Date.now() / HALF_MINUTE_MS)),
  })}`,
  weight: 2,
  read: (all: Array<RawEvent>) => all,
})

function asked(wanted: EventsWanted, limit: number): Ask<Array<RawEvent>> {
  if ('id' in wanted) {
    const { id } = wanted
    return {
      to: `${GAMMA}/events/${/^\d+$/.test(id) ? '' : 'slug/'}${encodeURIComponent(id)}`,
      weight: 2,
      orElse: (said) => (/not found/i.test(said) ? { answer: [] } : null),
      read: (one: RawEvent) => [one],
    }
  }
  if ('text' in wanted) {
    const query = new URLSearchParams({
      q: wanted.text,
      limit_per_type: String(limit),
      events_status: 'active',
      search_tags: 'false',
      search_profiles: 'false',
    })
    return {
      to: `${GAMMA}/public-search?${query}`,
      weight: 3,
      read: ({ events }: { events?: Array<RawEvent> | null }) =>
        (events ?? []).filter(isOn),
    }
  }
  const about: Record<string, string> =
    'category' in wanted
      ? { tag_slug: wanted.category.trim().toLowerCase().replace(/\W+/g, '-') }
      : 'series' in wanted
        ? {
            series_slug: wanted.series,
            order: 'endDate',
            ascending: 'true',
            end_date_min: new Date(
              Math.floor(Date.now() / HALF_MINUTE_MS) * HALF_MINUTE_MS,
            ).toISOString(),
          }
        : {}
  const ask = list(about, limit)
  // An hour that is over stays open until somebody has said how it ended.
  const isLeft = ({ endDate }: RawEvent) =>
    !('series' in wanted) || (moment(endDate) ?? Infinity) > Date.now()
  return {
    ...ask,
    read: (all: Array<RawEvent>) =>
      all.filter((each) => isOn(each) && !isPlayed(each) && isLeft(each)),
  }
}

const events = (
  wanted: EventsWanted,
  limit: number,
): Asks<Array<PredictionEvent>> => ({
  asks: [asked(wanted, limit)],
  read: ([all]: [Array<RawEvent>]) => all.slice(0, limit).map(event),
})

// Prices

const SECOND_MS = 1_000
const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

/**
 * How far apart its prices are, in seconds, and how far back they go. The next
 * ones are further apart and go further back.
 */
const TIERS = [
  { every: 60, reach: 7 * DAY_MS },
  { every: 300, reach: 58 * DAY_MS },
  { every: 1_800, reach: 88 * DAY_MS },
]
/** These go back to the beginning, and come all at once. */
const FOREVER = 10_800

/** How far apart they may be for a candle of this length, nearest first. */
const FOR: Partial<Record<Timeframe, Array<number>>> = {
  '1m': [60],
  '5m': [60, 300],
  '1h': [300, 1_800],
}
/** What fills in the last ones, which only the finer ones know yet. */
const ENDS_WITH: Partial<Record<Timeframe, { every: number; for: number }>> = {
  '1h': { every: 60, for: 2 * HOUR_MS },
  '1d': { every: 300, for: DAY_MS },
}
/** This many of its last prices may not have been written down yet. */
const MISSING = 5

/** What something cost, from then on and until the next one. */
type Point = { ts: number; price: number }

/**
 * Candles out of prices. Each one opens at what the last one closed at, because
 * that was the price at that moment. It is left out when nobody knows how it
 * ends, and the first ones when nobody knows how they began.
 */
export function candlesOf(
  points: Array<Point>,
  from: number,
  to: number,
  span: number,
): Array<Candle> {
  let next = points.findIndex(({ ts }) => ts > from)
  if (next < 0) next = points.length
  let price: number | null = next > 0 ? points[next - 1].price : null
  const bars: Array<Candle> = []
  for (let ts = from; ts < to; ts += span) {
    const inside: Array<number> = []
    while (next < points.length && points[next].ts <= Math.min(ts + span, to)) {
      inside.push(points[next++].price)
    }
    const open: number | undefined = price ?? inside.at(0)
    if (open === undefined) continue
    price = inside.at(-1) ?? open
    bars.push({
      ts,
      open,
      high: Math.max(open, ...inside),
      low: Math.min(open, ...inside),
      close: price,
      volume: 0,
    })
  }
  return bars
}

const history = (id: string, about: Record<string, number | string>) =>
  `${DATA}/prices-history?${new URLSearchParams([
    ['token_id', id],
    ...Object.entries(about).map(([name, value]) => [name, String(value)]),
  ])}`

const startOf = (ts: number, span: number): number => ts - (ts % span)

function candles(
  which: Market,
  timeframe: Timeframe,
  { limit, before }: Page,
): Ask<Array<Candle>> | null {
  const span = SPAN_MS[timeframe]
  const now = Date.now()
  const { closedAt, beganAt = 0 } = which.own ?? {}
  const isOver = typeof closedAt === 'number' && closedAt < now
  const last = isOver ? closedAt : now
  // It goes on behind the last candle that is whole.
  const isLatest = before === null || before > last
  const to = isLatest ? startOf(last, span) + span : before
  let from = Math.max(to - limit * span, startOf(Number(beganAt), span))
  const tiers = TIERS.filter(({ every }) => FOR[timeframe]?.includes(every))
  const tier =
    tiers.find(({ reach }) => from > now - reach) ?? tiers.at(-1) ?? null
  if (tier) {
    const oldest = startOf(now - tier.reach, span) + span
    from = Math.max(from, oldest)
  }
  if (from >= to) return null

  const window = tier
    ? history(which.id, {
        start: from / SECOND_MS,
        end: Math.ceil(Math.min(to, last) / SECOND_MS) + tier.every,
        bucket_seconds: tier.every,
      })
    : history(which.id, { interval: 'max', bucket_seconds: FOREVER })
  const start = history(which.id, { as_of: from / SECOND_MS })
  const { [timeframe]: end } = ENDS_WITH
  const tailAt = now - (end?.for ?? 0)
  const tail =
    end && isLatest && last > tailAt
      ? history(which.id, {
          start: startOf(tailAt, end.every * SECOND_MS) / SECOND_MS,
          bucket_seconds: end.every,
        })
      : null
  const finest = (tail ? end?.every : tier?.every) ?? FOREVER

  return {
    to: window,
    weight: 5,
    next: ({ data }: RawPoints, asked) => {
      const begins = (data.at(0)?.timestamp ?? Infinity) * SECOND_MS
      if (asked === window && begins > from && from > Number(beganAt)) {
        return start
      }
      return tail && asked !== tail ? tail : null
    },
    read: (pages: Array<RawPoints>) => {
      const told = pages.flatMap(({ data }) => data)
      const points = told
        .map(({ timestamp, price }) => ({ ts: timestamp * SECOND_MS, price }))
        .sort((a, b) => a.ts - b.ts)
      const isRound = ({ resolution_seconds: every }: RawPoint) => every > 0
      const known = Math.min(
        last,
        Math.max(
          now - MISSING * finest * SECOND_MS,
          ...told.filter(isRound).map(({ timestamp }) => timestamp * SECOND_MS),
        ),
      )
      // After this nobody knows what it cost, but for the price of right now.
      const until = isOver && known === last ? last : startOf(known, span)
      const whole = candlesOf(
        points.filter(({ ts }) => ts <= until),
        from,
        Math.min(until, to),
        span,
      )
      const latest = points.at(-1)
      if (!isLatest || isOver || !latest) return whole
      const begun = startOf(now, span)
      const [forming] = candlesOf(
        begun <= known ? points : [latest],
        begun,
        begun + span,
        span,
      )
      return [...whole.filter(({ ts }) => ts < begun), forming]
    },
  }
}

function tickerOf(raw: RawMarket, index: number): TickerNews {
  const last = pricesOf(raw).at(index) ?? undefined
  const change = changeOf(raw, index)
  return {
    ...(last === undefined ? {} : { last }),
    ...quotes(raw, index),
    worth24h: number(raw.volume24hr),
    ...(last === undefined || change === null
      ? {}
      : { dayAgo: Number((last - change).toFixed(6)) }),
  }
}

const sideOf = (raw: 'BUY' | 'SELL', isSame: boolean): Side =>
  (raw === 'BUY') === isSame ? 'buy' : 'sell'

/**
 * Who buys the other answer at 0.4 takes somebody's 0.6 for this one. Some of
 * its prices are what was paid through the number of contracts: 0.6599999998.
 */
const mirrored = (price: number, isSame: boolean): number =>
  isSame ? Number(price.toFixed(6)) : otherPrice(price)

function trades(all: Array<RawTrade>, which: Market): Array<Trade> {
  const other = otherOf(which)
  const seen = new Map<string, number>()
  return all.flatMap((raw) => {
    const isSame = raw.token_id === which.id
    if (!isSame && raw.token_id !== other) return []
    // One order that took two others of the same size is told twice, alike.
    const name = `${raw.transaction_hash} ${raw.token_id.slice(-6)} ${raw.price} ${raw.size}`
    const count = (seen.get(name) ?? 0) + 1
    seen.set(name, count)
    return {
      id: `${name} ${count}`,
      price: mirrored(raw.price, isSame),
      size: raw.size,
      side: sideOf(raw.side, isSame),
      ts: raw.timestamp * SECOND_MS,
    }
  })
}

const levels = (all: Array<RawLevel>): Array<Level> =>
  all.map(({ price, size }) => [Number(price), Number(size)])

const wholeBook = (raw: RawBook): BookNews => ({
  bids: levels(raw.bids),
  asks: levels(raw.asks),
  whole: true,
  ...(raw.seq === undefined ? {} : { seq: raw.seq }),
  ts: Number(raw.timestamp),
})

const EMPTY: BookNews = { bids: [], asks: [], whole: true }

// Streams

/** What a topic needs to hear, and whether its first word is a whole book. */
type Wanted = { ids: Array<string>; isBook?: true }

const bookTopic = (id: string): Topic => ({
  name: `book:${id}`,
  ask: { ids: [id], isBook: true } satisfies Wanted,
  socket: 'market',
})
/** Its prices and its trades, which are those of the other answer too. */
const tapeTopic = (which: Market): Topic => {
  const other = otherOf(which)
  return {
    name: `tape:${which.id}`,
    ask: { ids: [which.id, ...(other ? [other] : [])] } satisfies Wanted,
    socket: 'market',
  }
}

/** What is remembered of a connection, under a name of its own each. */
function note<T>(line: Line, name: string, begin: () => T): T {
  if (!line.notes.has(name)) line.notes.set(name, begin())
  return line.notes.get(name) as T
}
/** How many topics want to hear of an answer. */
const heldOn = (line: Line) =>
  note(line, 'held', () => new Map<string, number>())
const othersOn = (line: Line) =>
  note(line, 'others', () => new Map<string, string>())
/** The last middle told of each. */
const middlesOn = (line: Line) =>
  note(line, 'middles', () => new Map<string, string>())
/** Which count of its changes a book belongs to. */
const epochsOn = (line: Line) =>
  note(line, 'epochs', () => new Map<string, string>())

function join(asks: Array<Wanted>, line: Line): Array<string> {
  const isFirst = !line.notes.has('held')
  const held = heldOn(line)
  const fresh = new Set<string>()
  /** Told already, and yet somebody needs the first word. */
  const again = new Set<string>()
  for (const { ids, isBook } of asks) {
    const [one, other] = ids
    if (other) othersOn(line).set(one, other).set(other, one)
    for (const id of ids) {
      const count = held.get(id) ?? 0
      held.set(id, count + 1)
      if (count === 0) fresh.add(id)
      else if (isBook && !fresh.has(id)) again.add(id)
    }
  }
  if (isFirst) {
    return [JSON.stringify({ assets_ids: [...fresh], type: 'market' })]
  }
  const say = (operation: string, ids: Array<string>): Array<string> =>
    ids.length > 0 ? [JSON.stringify({ operation, assets_ids: ids })] : []
  return [
    ...say('unsubscribe', [...again]),
    ...say('subscribe', [...again, ...fresh]),
  ]
}

function leave(asks: Array<Wanted>, line: Line): Array<string> {
  const held = heldOn(line)
  const gone = asks
    .flatMap(({ ids }) => ids)
    .filter((id) => {
      const count = (held.get(id) ?? 1) - 1
      if (count > 0) held.set(id, count)
      else held.delete(id)
      return count === 0
    })
  if (gone.length === 0) return []
  return [JSON.stringify({ operation: 'unsubscribe', assets_ids: gone })]
}

/** What an answer costs, when that is not what it did a moment ago. */
function pricesNow(
  id: string,
  best: { bid?: string; ask?: string },
  ts: number,
  line: Line,
): Array<News> {
  const [bid, ask] = [quoted(best.bid), quoted(best.ask)]
  const middles = middlesOn(line)
  const now = `${bid} ${ask}`
  if (middles.get(id) === now) return []
  middles.set(id, now)
  const on = `tape:${id}`
  // Where nobody bids it takes 0 for the bid, and where nobody asks 1.
  const last = Number((((bid ?? 0) + (ask ?? 1)) / 2).toFixed(6))
  if (bid === null && ask === null) return [{ on, ticker: { bid, ask, ts } }]
  return [
    { on, ticker: { last, bid, ask, ts } },
    { on, prices: [{ price: last, ts }] },
  ]
}

function readBook(raw: RawBook, line: Line): Array<News> {
  const id = raw.asset_id
  if (raw.epoch) epochsOn(line).set(id, raw.epoch)
  const best = {
    bid: raw.bids
      .map(({ price }) => price)
      .sort(byPrice)
      .at(-1),
    ask: raw.asks
      .map(({ price }) => price)
      .sort(byPrice)
      .at(0),
  }
  return [
    { on: `book:${id}`, book: wholeBook(raw) },
    ...pricesNow(id, best, Number(raw.timestamp), line),
  ]
}
const byPrice = (a: string, b: string): number => Number(a) - Number(b)

function readChanges(
  all: Array<RawChange>,
  ts: number,
  line: Line,
): Array<News> {
  const epochs = epochsOn(line)
  const news: Array<News> = []
  for (const id of new Set(all.map((change) => change.asset_id))) {
    const mine = all.filter((change) => change.asset_id === id)
    const { epoch, best_bid: bid, best_ask: ask } = mine[mine.length - 1]
    // Its numbers begin again when it does, and nobody could tell what is missing.
    if (epoch && (epochs.get(id) ?? epoch) !== epoch) {
      return [{ lost: 'It began to count its changes anew' }]
    }
    const numbers = mine.flatMap(({ seq }) => seq ?? [])
    const of = (side: RawChange['side']) =>
      levels(mine.filter((change) => change.side === side))
    news.push(
      {
        on: `book:${id}`,
        book: {
          bids: of('BUY'),
          asks: of('SELL'),
          ...(numbers.length === 0
            ? {}
            : { from: Math.min(...numbers), seq: Math.max(...numbers) }),
          ts,
        },
      },
      ...pricesNow(id, { bid, ask }, ts, line),
    )
  }
  return news
}

function readTrade(
  raw: Extract<Frame, { event_type: 'last_trade_price' }>,
  line: Line,
): Array<News> {
  const ts = Number(raw.timestamp)
  const count = note(line, 'trades', () => ({ told: 0 }))
  const id = `${ts} ${++count.told}`
  const other = othersOn(line).get(raw.asset_id)
  const tell = (about: string, isSame: boolean): News => ({
    on: `tape:${about}`,
    trades: [
      {
        id,
        price: mirrored(Number(raw.price), isSame),
        size: Number(raw.size),
        side: sideOf(raw.side, isSame),
        ts,
      },
    ],
  })
  return [tell(raw.asset_id, true), ...(other ? [tell(other, false)] : [])]
}

function readFrame(frame: Frame, line: Line): Array<News> {
  if (frame.event_type === 'book') return readBook(frame, line)
  if (frame.event_type === 'price_change') {
    return readChanges(frame.price_changes, Number(frame.timestamp), line)
  }
  return frame.event_type === 'last_trade_price' ? readTrade(frame, line) : []
}

const ticker = (which: Market): Ask<TickerNews> =>
  byAnswer([which.id], ([raw]) =>
    raw ? tickerOf(raw, Number(which.own?.index)) : {},
  )

const lastTrades = (which: Market): Ask<Array<Trade>> => ({
  to: `${DATA}/trades?${new URLSearchParams({
    condition: String(which.own?.question),
    limit: '100',
  })}`,
  weight: 5,
  read: ({ data }: { data: Array<RawTrade> }) => trades(data, which),
})

const book = (which: Market): Ask<BookNews> => ({
  to: `/book?token_id=${encodeURIComponent(which.id)}`,
  // There is no book any more once a question is over.
  orElse: (said) => (/no orderbook/i.test(said) ? { answer: EMPTY } : null),
  read: wholeBook,
})

export const polymarket: ExchangeFile = {
  id: 'polymarket',
  name: 'Polymarket',
  kinds: ['outcome'],
  rest: ({ paper }) => (paper ? null : CLOB),
  // What has the lowest limit there may be asked 200 times in ten seconds.
  budget: { weight: 1_000, perMs: 10_000 },
  refusal,

  sockets: {
    market: {
      url: () => 'wss://ws-subscriptions-clob.polymarket.com/ws/market',
      ping: { everyMs: 10_000, frame: () => 'PING' },
      room: 200,
      join: (asks, _, line) => join(asks, line),
      leave: (asks, _, line) => leave(asks, line),
      read: (frame: Frame | Array<Frame> | string, line) => {
        if (frame === 'PONG') return ['pong']
        // It has a word for what it did not need to do, such as NO NEW ASSETS.
        if (typeof frame === 'string') return []
        return [frame].flat().flatMap((each) => readFrame(each, line))
      },
    },
    account: accountSocket,
  },

  account: polymarketAccount,

  outcomes: { named: [named], events },

  timeframes: { '1m': '60', '5m': '300', '1h': '3600', '1d': '86400' },
  candlesPerAsk: (timeframe) =>
    timeframe === '1d' ? 3_650 : timeframe === '1m' ? 1_000 : 300,
  pagesAreTime: true,
  candles,
  watchPrices: (which) => ({ topics: [tapeTopic(which)] }),

  ticker,
  watchTicker: (which) => ({
    topics: [tapeTopic(which)],
    first: ticker(which),
  }),
  trades: lastTrades,
  watchTrades: (which) => ({
    topics: [tapeTopic(which)],
    first: lastTrades(which),
  }),
  book,
  // The first is for a question that is over, of which it says nothing at all.
  watchBook: (which) => ({ topics: [bookTopic(which.id)], first: book(which) }),
}
