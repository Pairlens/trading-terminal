// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What an exchange file says, and the whole of it.
 *
 * A file DESCRIBES an exchange: its addresses, how its messages are spelled and
 * what they mean. It opens no connection, starts no timer and remembers nothing.
 * All of that is in `core/`, written once, so a repair there is a repair for
 * every exchange. When an exchange needs something this format cannot say, the
 * format grows; the file does not start doing it by itself.
 *
 * Three things a file never has to do. Sizes go out as the exchange counts
 * them, the core turns contracts into coins. Order does not matter, the core
 * sorts. And a request that failed is not its business: `read` only ever sees
 * an answer that `refusal` had nothing against.
 */

import type { TroubleKind } from './errors'
import type {
  AccountOrder,
  Balance,
  Candle,
  EventsWanted,
  Funding,
  Key,
  Level,
  Leverage,
  Market,
  MarketKind,
  PastFunding,
  PastOpenInterest,
  Position,
  PredictionEvent,
  Side,
  Ticker,
  Timeframe,
  Trade,
  Trigger,
  TriggerKind,
} from './types'

/** What an address can depend on. */
export type Where = {
  /** The country somebody declared, as two letters. Null when nobody asked. */
  region: string | null
  /** The exchange's own test network or demo account. */
  paper: boolean
}

/** One request, and how to read what comes back. */
export type Ask<T> = {
  /** A path under `rest`, or a whole address for another host. */
  to: string
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  headers?: Record<string, string>
  body?: string
  /** What it takes out of the exchange's budget. 1 when left out. */
  weight?: number
  /** Goes through the account's `sign` before it leaves. */
  signed?: true
  /** Does not wait for its turn: an order that leaves late is another order. */
  urgent?: true
  /**
   * No web page may read this answer, though it may read others of theirs. With
   * `answers` that is what a page gets in its place, for a part of something
   * that is worth having without it.
   */
  needsApp?: true | { answers: unknown }
  /**
   * For a list that comes in pages: where the next one is, and null after the
   * last. `to` is where this one came from, for an exchange that does not say
   * which page it is. `read` gets all of them, in order, and never only some.
   */
  next?: (answer: any, to: string) => string | null
  /**
   * What to ask in its place when the exchange said no to it, in these words, or
   * what to take for the answer. Null when that no is the answer. For a rule
   * nobody can look up, such as how long a stop may wait: what was refused
   * changed nothing.
   */
  orElse?: (said: string) => Ask<T> | { answer: T } | null
  /** Gets the parsed answer. Throwing means that it could not be read. */
  read: (answer: any) => T
}

/** Something that takes several requests. `read` gets all the answers, in order. */
export type Asks<T, TAsk = Ask<any>> = {
  asks: Array<TAsk>
  /**
   * What to ask once these are answered, such as each market that has something.
   * `read` gets those answers after the first ones.
   */
  more?: (answers: any) => Array<TAsk>
  /**
   * One of them that fails is no reason to have none: `read` gets null in its
   * place. Only when nobody answered that is an error.
   */
  evenSome?: true
  read: (answers: any) => T
}

/**
 * Something said on the account's own connection and not by request, for an
 * exchange that takes its orders there. The answer comes back as news that
 * names the number it was asked under, and goes through `refusal` like any
 * other.
 */
export type Say<T> = {
  /** Which of the file's sockets. */
  socket: string
  frame: (number: number, badge: Badge) => string
  /** What to take for the answer when it said no in these words. See `Ask`. */
  orElse?: (said: string) => { answer: T } | null
  read: (answer: any) => T
}

/**
 * Something to ask about an account: by request, or on its own connection. An
 * exchange that lets no web page sign a request may let one in there.
 */
export type Question<T> = Ask<T> | Say<T>
export type Questions<T> = Asks<T, Question<any>>

/**
 * Something an exchange tells and cannot be asked. The core listens until
 * `read` finds it, and leaves. Its topic is for this alone: whoever is there
 * already has heard the first word, and nobody hears it twice.
 */
export type Look<T> = {
  topic: Topic
  /** Undefined while this was not it. */
  read: (news: News) => T | undefined
}

/** One thing to hear about on a socket. */
export type Topic = {
  /** Unique on its socket, and what `read` gives back as `on`. */
  name: string
  /** What `join` and `leave` need to know to ask for it. */
  ask: unknown
  /** Which of the file's sockets. Its only one when left out. */
  socket?: string
  /**
   * The first word is what counts, so it is asked for anew even when somebody
   * left a moment ago.
   */
  anew?: true
}

export type BookNews = {
  /** The levels that changed, or all of them. A size of 0 takes a price away. */
  bids: Array<Level>
  asks: Array<Level>
  /** This is the whole book, not what changed in it. */
  whole?: boolean
  /**
   * Levels that go away by their place in the book as it was, best first and
   * counted from 0, for exchanges that say it that way.
   */
  gone?: [bids: Array<number>, asks: Array<number>]
  /** The number of this message, or the last one it covers. */
  seq?: number
  /** The number that has to come right before it. */
  after?: number
  /** The first number it covers, when it covers several. */
  from?: number
  /** What the exchange says the book adds up to now. See `BookStream`. */
  checksum?: number
  /**
   * The most levels a side has in a whole book that was asked for. One that has
   * as many goes on behind the last of them, and nobody told us how.
   */
  upTo?: number
  ts?: number
}

/** What something cost at a moment, whether anybody traded or not. */
export type PriceTick = { price: number; ts: number }

/** What a frame said. A file may answer with any number of these. */
/**
 * As much of a ticker as an exchange says. `dayAgo` is what it cost 24 hours
 * ago, for one that says the change once and the price again and again.
 */
export type TickerNews = Partial<Ticker> & { dayAgo?: number }

export type News =
  | { on: string; ticker: TickerNews }
  | { on: string; trades: Array<Trade> }
  /** What it costs now, oldest first. See `ExchangeFile.watchPrices`. */
  | { on: string; prices: Array<PriceTick> }
  | { on: string; candles: Array<Candle> }
  | { on: string; book: BookNews }
  /** Orders something happened to, or with `whole` all that are open. */
  | {
      on: string
      orders: Array<OrderNews>
      whole?: boolean
      /** The trades it tells of in the same breath, for what each one cost. */
      fills?: Array<Fill>
    }
  /** With `whole` some that happened before, for a start. */
  | { on: string; fills: Array<Fill>; whole?: boolean }
  /** The exchange took what we asked for. Only an account waits for this. */
  | { on: string; joined: true }
  /** What there is of money or positions, all of it. */
  | { on: string; balances: Array<Balance> }
  | { on: string; positions: Array<PositionNews> }
  /** The exchange will not send this topic, in its own words. */
  | { on: string; refused: string; kind?: TroubleKind }
  /** What it has to say to a `Say`. */
  | { answers: number; said: unknown }
  /** It answered our ping. */
  | 'pong'
  /** It is ready to be asked. See `SocketRule.waits` and `signIn`. */
  | 'ready'
  /** It did not take our `signIn`, in its own words. */
  | { denied: string }
  /** This connection is no good any more and another one is needed. */
  | { lost: string }

/** One open connection, as `read` sees it. New for every connection. */
export type Line = {
  /** Sends a frame right away, for a server that pings and wants an answer. */
  answer: (frame: string) => void
  /** Room for what an exchange says once and refers to later, like a channel's number. */
  notes: Map<string, unknown>
}

export type SocketAddress = {
  url: string
  pingEveryMs?: number
  /**
   * It runs out unless it is asked for again this often. When another one comes
   * back we go there.
   */
  againEveryMs?: number
  /**
   * What to ask then to go on with this one, for an exchange that would hand out
   * a new one each time. When the connection broke it is asked too, before
   * another address is.
   */
  keep?: Ask<unknown>
  /** Something that comes with it, for the frames that have to show it. */
  token?: string
}

/** What a frame may have to show, on the connection of an account. */
export type Badge = {
  /** What came with the address. Empty when nothing did. */
  token: string
}

export type SocketRule = {
  /**
   * Where it is. An exchange that hands out addresses is asked for one, with a
   * signature when it is the address of somebody's account.
   */
  url: (where: Where) => string | Ask<SocketAddress>
  /** What keeps it open. An answer to it has to come back, as proof of life. */
  ping?: { everyMs: number; frame: () => string }
  /**
   * For a server that says something by itself on a quiet connection: after
   * this long without a word the connection counts as dead. With a `ping` this
   * is worked out from it.
   */
  silenceMs?: number
  /** Nothing may be asked before a frame was read as 'ready'. */
  waits?: boolean
  /**
   * The first frame on the connection of an account, for an exchange that wants
   * to know who is there. It waits for 'ready' after it.
   */
  signIn?: (key: Key, at: number, where: Where) => string
  /** How many topics one connection takes. More of them open another one. */
  room?: number
  /** How many topics fit in one frame. All of them when left out. */
  perFrame?: number
  /** How many frames it takes in how much time. */
  pace?: { frames: number; perMs: number }
  /**
   * What a frame asks for takes the place of everything that was asked before.
   * So `join` gets all topics of the connection each time one comes or goes, and
   * `leave` is never called.
   */
  replaces?: true
  /**
   * The frames that ask for these topics. `line` is the one that `read` gets,
   * for an exchange that calls a topic by a number it has told us.
   */
  join: (asks: Array<any>, badge: Badge, line: Line) => Array<string>
  leave: (asks: Array<any>, badge: Badge, line: Line) => Array<string>
  /**
   * Reads one frame: parsed when it was JSON, else its text, or its bytes when
   * it was not text. One that came as a gzip file is unpacked already.
   */
  read: (frame: any, line: Line) => Array<News>
}

/** What to listen to, and what to show until it speaks. */
export type Stream<T> = {
  topics: Array<Topic>
  /** For a stream that says nothing until something happens. */
  first?: Ask<T>
}

export type BookStream = Stream<BookNews> & {
  /** Where the whole book comes from when the stream only says what changed. */
  whole?: Ask<BookNews>
  /** How many levels a side has. What falls out of it is dropped. */
  keep?: number
  /**
   * Adds the book up the way the exchange does, to compare the two. Null when
   * that cannot be done with these numbers.
   */
  checksum?: (book: { bids: Array<Level>; asks: Array<Level> }) => number | null
}

export type Refusal = {
  kind: TroubleKind
  /** The exchange's own words. */
  said?: string
  /**
   * For a wrong key: the account asks nothing with it until then and gives the
   * same answer by itself. Some lock everybody out who goes on trying one.
   */
  retryAfterMs?: number
  /**
   * It was sent back unread because of its signature, such as a number that
   * another request had overtaken. The core signs it anew and sends it again.
   */
  again?: true
}

/** Candles an exchange does not have, and the shorter ones to make them of. */
export type Folds = Partial<Record<Timeframe, Timeframe>>

/** One page of the past. */
export type Page = {
  limit: number
  /** Only what is older than this moment, in milliseconds. */
  before: number | null
}

// Accounts

/**
 * An order as a message tells it. What it does not say is left out: a field
 * that is null says that there is none.
 */
export type OrderNews = {
  id: string
  marketId: string
  side: Side
  /**
   * Its number since its trigger went off, at an exchange that gives it another
   * one then. `id` stays the one it began with. When there is no `state` next
   * to it, what became of the order is told under this number. An exchange that
   * does not say the number leaves both out, see `AccountFile.became`.
   */
  nowId?: string
  /** What it cost, for an exchange that means the quote currency and says so nowhere. */
  quoteFee?: string
} & Partial<Omit<AccountOrder, 'id' | 'market' | 'side'>>

/** One trade of ours. */
export type Fill = {
  id: string
  orderId: string
  ownId: string | null
  marketId: string
  side: Side
  price: string
  size: string
  fee: { amount: string; currency: string } | null
  ts: number
}

/** An order the core has read and checked, on its way out. */
export type OrderOut = {
  /** After `ownId`. */
  id: string
  /** When it was read, in milliseconds. */
  at: number
  market: Market
  side: Side
  type: 'market' | 'limit'
  /** The way the exchange counts it: contracts where it has them. */
  size: string
  /** `size` is an amount of the quote currency. */
  isMoney: boolean
  /**
   * Of a limit order. Of a market order it is the worst price it may fill at,
   * and only there when the file has `worstPrice` for an order like this one, or
   * `walksBook`.
   */
  price: string | null
  /**
   * What a purchase at market comes to, and how much it gets for that by the
   * book of a moment ago. Only where the file has `walksBook`.
   */
  worth: string | null
  gets: string | null
  postOnly: boolean
  reduceOnly: boolean
  trigger: Trigger | null
  /** The other half of a pair, only where the file has `takesPairs`. */
  otherTrigger: Trigger | null
  /** Both sell at market. `price` is the worst one again. */
  exits: Array<{ trigger: string; kind: TriggerKind; price: string | null }>
  /**
   * The leverage it was asked for with, or with `leverageOnOrder` what is set
   * for its market. Null where neither is so.
   */
  leverage: Leverage | null
}

/** What an exchange says to an order it took. */
export type Placed = {
  id: string
  filled?: string
  averagePrice?: string
  /** It took the order and not what came along with it, in its own words. */
  butNot?: string
}

/** `size` is counted the way the exchange counts it. */
export type PositionNews = { marketId: string } & Omit<Position, 'market'>

/** What decides whether an exchange takes an order the way it is written. */
export type OrderShape = Pick<OrderOut, 'market' | 'side' | 'type'> & {
  isMoney: boolean
  hasTrigger: boolean
}

/** What goes onto a request that is signed. */
export type Signature = Pick<Ask<unknown>, 'to' | 'headers' | 'body'>

export type AccountFile = {
  /**
   * For an exchange with two kinds of account under one kind of key, each with
   * requests of its own. `is` asks whether this one is of the other kind, once,
   * or says so where nobody has to be asked. The key, its signature and its
   * fields are those of the first.
   */
  otherKind?: {
    is: (where: Where) => Ask<boolean> | boolean
    file: AccountFile
  }
  /**
   * What only the exchange can say about an account and its requests have to
   * repeat, such as its number. Asked once, before the first thing somebody
   * wants, and one after the other. What it answers is in `key` from then on,
   * next to what was there. A sentence says why this account cannot be used, and
   * null that there is nothing left to ask.
   */
  about?: Array<(key: Key) => Ask<Key | string> | Asks<Key | string> | null>
  /** What a key is made of, in the exchange's own words. */
  keyFields: Array<string>
  /** What is wrong with a key by the look of it, as a sentence. */
  keyTrouble?: (key: Key) => string | null
  /** Asks the exchange what a key may do. Reads a sentence when it may not trade. */
  checkKey?: (key: Key) => Question<string | null> | Questions<string | null>
  /**
   * On some of its accounts an order like this one would be another order, so
   * `checkKey` is asked before the first of them leaves.
   */
  checkFirst?: (order: OrderShape) => boolean
  /**
   * Puts the signature on a request. `at` is this moment, and never the same
   * twice, so it does for a number that may be used once.
   */
  sign: (
    ask: Ask<unknown>,
    key: Key,
    at: number,
    where: Where,
  ) => Signature | Promise<Signature>

  /**
   * The accounts of this region whose answers it lets no web page read, the way
   * a sentence ends: 'its European accounts'.
   */
  needsApp?: (where: Where) => string | null
  /**
   * A web page may read what it answers about an account and not when it says
   * no. So nobody can tell a key it does not know from a broken connection there.
   */
  hidesNo?: true

  /**
   * What is signed carries a number that has to be higher every time, so what
   * only reads goes out one after the other. An order never waits for that.
   */
  inTurn?: true
  /** Other names its answers have for a market, next to `id`. */
  marketNames?: (market: Market) => Array<string>

  /** Our id for an order in the form it takes. The same one every time. */
  ownId: (id: string) => string
  /** It takes limit orders and nothing else. */
  onlyLimits?: true
  /**
   * Its market orders are limit orders with the worst price somebody accepts.
   * How far that is from the middle of the book, and from the price of a
   * trigger, as a fraction. With `for` that is only so of some of them.
   */
  worstPrice?: {
    market: number | ((market: Market) => number)
    trigger: number
    for?: (order: OrderShape) => boolean
  }
  /**
   * Its market orders say the worst price they take, and a purchase what it
   * comes to. The core walks the book for that, no further from the best price
   * than this says, and what is not there is not asked for.
   */
  walksBook?: (best: number) => number
  /** It takes a size in money, for an order like this one. */
  takesMoney?: (order: OrderShape) => boolean
  /** It takes nothing that waits for a trigger. */
  noTriggers?: true
  /**
   * It is told the price an order waits for and not from which side, and goes by
   * where the price is then. So the core looks first: a stop that was passed
   * already would be a target there.
   */
  triggersByPrice?: true
  /** A stop or a target may only close something there, never open. */
  triggersClose?: true
  /**
   * What waits for a trigger goes as a limit order there and never at market,
   * or with 'buy' only what buys. A pair is one order and may.
   */
  triggersAreLimits?: true | 'buy'
  /**
   * An order that waits for a trigger keeps no id of ours. So when the answer
   * to one got lost, nobody can say whether it is there.
   */
  triggersAreNameless?: true
  /** It takes a stop and a target for the same size as one order. */
  takesPairs?: true
  /** It takes a stop and a target along with an order like this one. */
  takesExits?: (order: OrderShape) => boolean
  place: (order: OrderOut, key: Key) => Question<Placed>
  /**
   * The exchange's number for an order, where that follows from what is in it.
   * When the answer to one got lost it is looked for by this, and not by our id.
   */
  numberOf?: (order: OrderOut, key: Key) => string
  /**
   * For an exchange without a test network that looks an order over when asked,
   * and does not take it. On a paper account this goes out instead of `place`.
   * Nothing is left of it: a paper account has no orders and no positions then,
   * and the money it tells of is the real one. Of its `otherKind` it may be a
   * sentence that says why not.
   */
  tryOut?: ((order: OrderOut, key: Key) => Question<void>) | string
  /**
   * Every place the order may be in, as many exchanges keep stops apart. The
   * next one is asked when one says `gone`.
   */
  cancel: (market: Market, id: string, key: Key) => Array<Question<void>>
  /**
   * One order, by its number or by ours, in every place it may be in. Null, or
   * a refusal that says `gone`, when it is not there. `Asks` for a place that
   * takes more than one answer to say what it is.
   */
  order: (
    market: Market,
    which: { id: string } | { ownId: string },
    key: Key,
  ) => Array<
    | Question<OrderNews | null>
    | Questions<OrderNews | null>
    | Look<OrderNews | null>
  >
  /**
   * What an order went on as after its trigger, for an exchange that gives it
   * another number and does not say which one. Asked of an order that was told
   * without a `state` and without `nowId`, one place after the other. An answer
   * without a `state` is only its new number, and the core looks that up.
   */
  became?: (order: OrderNews, key: Key) => Array<Ask<OrderNews | null>>
  /**
   * An order that is over may be in none of those places, so one that is not
   * found may have been there. With 'waiting' that is only so of one that
   * waited for a trigger until somebody cancelled it, and with 'later' only
   * after a while: one that was sent a moment ago would still be there.
   */
  forgets?: true | 'waiting' | 'later'
  /**
   * What it says about orders comes a while after they were placed, and it does
   * not say how long that is. So one whose answer got lost and that is not found
   * may be there all the same.
   */
  tellsLate?: true
  openOrders: (key: Key) => Questions<Array<OrderNews>> | Look<Array<OrderNews>>
  /** Its stream sends the whole list of open orders, again and again. */
  streamsOpenOrders?: true
  /** The last ones that are over. */
  pastOrders?: (
    key: Key,
    kinds: Array<MarketKind>,
  ) => Questions<Array<OrderNews>> | Look<Array<OrderNews>>
  /** The same, for an exchange that says it of one market at a time. */
  pastOrdersOf?: (market: Market, key: Key) => Questions<Array<OrderNews>>
  /**
   * What an order becomes when its trigger goes off is told like a new order,
   * and where it came from in a message of its own, with `nowId`. So the core
   * waits a moment before it takes one for somebody else's.
   */
  linksLater?: true
  /**
   * Its messages about orders do not say what they filled at, so the core works
   * that out from our trades.
   */
  fills?: (key: Key) => Ask<Array<Fill>>
  /**
   * All trades of one order, for an exchange whose messages leave out what they
   * cost. The core asks when an order is over.
   */
  fillsOf?: (market: Market, id: string, key: Key) => Question<Array<Fill>>
  /**
   * Where to hear about orders and fills, on a connection of the account's own.
   * The core asks what the money is whenever something happened to an order.
   */
  watch: (key: Key) => Array<Topic>
  /**
   * For an exchange that tells this only to a program that puts its key in the
   * header of the connection, which no web page can: `watch` is empty then, and
   * the core asks for the open orders this often. In milliseconds.
   */
  asksEveryMs?: number

  balances: (
    key: Key,
    kinds: Array<MarketKind>,
  ) => Questions<Array<Balance>> | Look<Array<Balance>>
  positions?: (
    key: Key,
  ) =>
    | Ask<Array<PositionNews>>
    | Asks<Array<PositionNews>>
    | Look<Array<PositionNews>>
  /** Every position shares the money of the account, none has its own. */
  onlyCross?: true
  /**
   * Whether positions have money of their own is one setting for the whole
   * account. It is told and never changed for the sake of one market.
   */
  isolatesAll?: true
  /**
   * Only a position with money of its own has leverage of its own there, so
   * setting one takes it out of what the account shares.
   */
  leverageIsolates?: true
  /**
   * Its orders say what leverage they open with, or whether their position has
   * money of its own, and one that says it wrong is refused. So what is set is
   * asked for before an order leaves.
   */
  leverageOnOrder?: true
  leverage?: (market: Market, key: Key) => Ask<Leverage> | Asks<Leverage>
  /** One after the other. `now` is what it is, where the file can tell. */
  setLeverage?: (
    market: Market,
    to: Leverage,
    now: Leverage | null,
  ) => Array<Question<void>>
}

export type ExchangeFile = {
  /** Short and stable, for code: 'hyperliquid'. */
  id: string
  /** For people: 'Hyperliquid'. */
  name: string
  /** What it has that we know how to read. */
  kinds: Array<MarketKind>
  /** Where requests go. `null` when it has no such place, such as no test network. */
  rest: (where: Where) => string | null
  /** What every request carries, such as the mark of a demo account. */
  headers?: (where: Where) => Record<string, string>
  /** Its API lets no web page read an answer. */
  needsApp?: boolean
  /** How much may be asked in how much time, from one address. */
  budget: { weight: number; perMs: number }
  sockets: Record<string, SocketRule>
  /**
   * Whether this answer is a no, for exchanges that say so in the body, often
   * with a status of 200. What the status alone says is known already.
   */
  refusal?: (status: number, answer: any) => Refusal | null

  /**
   * Everything it lists of these kinds. Several requests when it takes several.
   * `inPage` is for an exchange whose own list no web page may read, and that
   * has another one it may. Left out where `outcomes` is there.
   */
  markets?: (
    kinds: Array<MarketKind>,
    inPage: boolean,
  ) => Array<Ask<Array<Market>>>
  /**
   * For an exchange where people bet on questions. It has more of them than
   * anybody would load, so each outcome is looked up by the exchange's own name
   * for it, and what there is to bet on is searched for.
   */
  outcomes?: {
    /**
     * Where to look for outcomes with these names, one place after the other.
     * The next one is asked for those that are still missing. An answer may
     * have others in it, which are kept for later.
     */
    named: Array<(ids: Array<string>) => Asks<Array<Market>>>
    /** The best ones first. */
    events: (
      wanted: EventsWanted,
      limit: number,
    ) => Asks<Array<PredictionEvent>>
  }
  /**
   * The market somebody means before the list is here, for a faster first look.
   * Never for an order: that waits for the list and its rules. Leave it out
   * where a number on the chart needs the list first, such as the size of a
   * contract.
   */
  guess?: (base: string, quote: string, settle?: string) => Market | null

  /** The candles it has, by what it calls them. */
  timeframes: Partial<Record<Timeframe, string>>
  /** Candles it does not have, and the ones the core makes them of. */
  folds?: Folds
  /** The same for a market that has fewer of them than the others do. */
  foldsOf?: (market: Market) => Folds | undefined
  /**
   * When its days begin, in milliseconds after midnight UTC. What the core makes
   * of shorter candles begins with them.
   */
  daysBegin?: number
  /**
   * The most candles one request brings. The core asks again for more. A
   * function where it depends on how long they are, or where the last ones
   * (`before` is null) come in other pages than the past.
   */
  candlesPerAsk:
    number | ((timeframe: Timeframe, before: number | null) => number)
  /**
   * Its history has a candle for a minute in which nothing traded. Its stream
   * does not, on any exchange, so the core writes them in between. A function
   * where some of its markets leave those minutes out.
   */
  writesQuiet?: boolean | ((market: Market) => boolean)
  /**
   * A page of its past is a stretch of time and not a number of candles, so an
   * empty one may only have been a quiet night. The core looks further back
   * before it takes one for the beginning.
   */
  pagesAreTime?: true
  /** Null for a page from before anything it tells. */
  candles: (
    market: Market,
    timeframe: Timeframe,
    page: Page,
  ) => Ask<Array<Candle>> | null
  /**
   * Left out where no stream has candles of every length. The core makes them
   * out of the trades then, on top of what `candles` says.
   */
  watchCandles?: (market: Market, timeframe: Timeframe) => Stream<Array<Candle>>
  /**
   * For an exchange whose history is of prices and not of trades, such as the
   * middle of the book: what the core makes its candles of in place of trades.
   * They have no volume. The last one that `candles` tells may be of the price
   * right now and nothing else, and those before it that it does not know yet
   * are left out.
   */
  watchPrices?: (market: Market) => Stream<Array<PriceTick>>

  /**
   * For an exchange that streams nothing to somebody without an account, or
   * nothing we could listen to. The core asks again and again then, this often,
   * and there is no `watchCandles` and none of the others. In milliseconds.
   */
  asksEveryMs?: {
    candles: number
    ticker: number
    trades: number
    book: number
  }

  ticker?: (market: Market) => Ask<TickerNews>
  /** Every market of these kinds at once. */
  tickers?: (
    kinds: Array<MarketKind>,
  ) => Asks<Array<{ id: string; ticker: TickerNews }>>
  /** This and `watchBook` are there unless `asksEveryMs` is. */
  watchTicker?: (market: Market) => Stream<TickerNews>
  /**
   * What it answers to a request is not what its stream says, so a price that
   * is asked for is one the core listens for a moment to. For `ticker` and
   * `tickers`, which are left out then.
   */
  hearsTickers?: true
  /**
   * `volume24h` comes in coins where every other size is in contracts, so the
   * core leaves it as it is.
   */
  dayInCoins?: true

  trades?: (market: Market) => Ask<Array<Trade>>
  /**
   * Left out, and `trades` too, where the side an exchange gives them means
   * nothing: a list of trades in the wrong colours is worse than none. Then
   * `watchCandles` has to be there.
   */
  watchTrades?: (market: Market) => Stream<Array<Trade>>

  book: (market: Market) => Ask<BookNews>
  watchBook?: (market: Market) => BookStream

  /** What every perpetual pays next. */
  fundings?: () => Asks<Array<Funding>>
  /** The most payments one request brings. */
  pastFundingsPerAsk?: number
  pastFundings?: (market: Market, page: Page) => Ask<Array<PastFunding>>
  /** How much of one contract is held, where `tickers` does not say it. */
  openInterest?: (market: Market) => Ask<PastOpenInterest>
  /** How much of a contract was held at the end of each of the last hours. */
  pastOpenInterest?: (
    market: Market,
    hours: number,
  ) => Ask<Array<PastOpenInterest>>

  /** Left out where nobody can trade through us. */
  account?: AccountFile

  /**
   * What is different at its practice site, where that takes other questions
   * than the real one.
   */
  atPractice?: Partial<Omit<ExchangeFile, 'id' | 'name' | 'atPractice'>>
}

/** How long one candle is. A month is counted as 30 days. */
export const SPAN_MS: Record<Timeframe, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '6h': 21_600_000,
  '8h': 28_800_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
  '3d': 259_200_000,
  '1w': 604_800_000,
  '1M': 2_592_000_000,
}
