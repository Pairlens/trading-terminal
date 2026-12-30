// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * An exchange somebody can use: a file that describes one, brought to life.
 */

import { ExchangeError, isExchangeError, mayPass } from '../errors'
import { SPAN_MS } from '../format'
import { webNetwork } from '../network'
import { createAccount } from './account'
import { askAll, createAsker, inTurn } from './asker'
import { askedBook, askedCandles, askedTicker, askedTrades } from './asked'
import { TopicPool } from './pool'
import { createLater } from './later'
import { createOutcomes } from './outcomes'
import { tradedSource } from './traded'
import {
  Shared,
  bookSource,
  candleSource,
  foldCandles,
  foldedSource,
  fullBook,
  fullTicker,
  hearPrices,
  keepAsking,
  readTrades,
  scaleCandles,
  tickerSource,
  times,
  tradeSource,
} from './watch'
import type { Account } from './account'
import type { Asker, Signer } from './asker'
import type {
  AccountFile,
  Ask,
  ExchangeFile,
  Page,
  SocketAddress,
  SocketRule,
  Topic,
  Where,
} from '../format'
import type { Network } from '../network'
import type {
  Book,
  Candle,
  CandleNews,
  EventsWanted,
  Funding,
  Key,
  Market,
  MarketKind,
  PastFunding,
  PastOpenInterest,
  PredictionEvent,
  Ticker,
  Timeframe,
  Trade,
} from '../types'
import type { Hear, HearState, Source } from './watch'

/**
 * A list of markets, when it came, and which of the exchange's addresses gave
 * it: some of them are several exchanges with markets of their own.
 */
export type KeptMarkets = { list: Array<Market>; at: number; from: string }

export type ExchangeOptions = {
  /** How to reach the internet. What the platform has built in when left out. */
  network?: Network
  /** The country the user declared, as two letters. */
  region?: string | null
  /** The exchange's own test network or demo account. */
  paper?: boolean
  /** Only these kinds of markets. Everything it has when left out. */
  kinds?: Array<MarketKind>
  /**
   * The list of markets as it was the last time, so nothing waits for a new
   * one. A new one is still fetched when this is older than an hour. It may
   * still be on its way, out of a file or a browser's storage.
   */
  markets?: KeptMarkets | Promise<KeptMarkets | null>
  /** Hears about every new list, to keep it for the next start. */
  onMarkets?: (kept: KeptMarkets) => void
  /**
   * What the exchange calls an outcome, for an app that has names of its own for
   * them. Null when nobody knows. It may have to look, and then it is asked
   * again whenever that failed.
   */
  outcomeId?: (name: string) => string | null | Promise<string | null>
  /** Levels on each side of a book. 500 when left out. */
  bookLevels?: number
  /** The time between a ping and its answer, in milliseconds. */
  onLatency?: (ms: number) => void
  /** Something went wrong that nobody was waiting for. For a log. */
  onTrouble?: (error: ExchangeError) => void
}

export type MarketName = { base: string; quote: string; settle?: string }

/** One outcome, by the exchange's own name for it: the `id` of its market. */
export type OutcomeName = { outcome: string }

/** A market from the list, or its name to look it up. */
export type MarketLike = Market | MarketName | OutcomeName

/** Ends a watch. Calling it twice does no harm. */
export type Stop = () => void

export type Exchange = {
  readonly id: string
  readonly name: string
  readonly timeframes: Array<Timeframe>

  /** Everything it lists. Asks again when the list is older than an hour. */
  markets: () => Promise<Array<Market>>
  /** One market. An `unlisted` error when it does not have it. */
  market: (name: MarketName | OutcomeName) => Promise<Market>
  /**
   * What there is to bet on, the best first. What it says of each outcome is
   * enough for a list. Everything about one is in its `market`.
   */
  events: (
    wanted: EventsWanted,
    limit?: number,
  ) => Promise<Array<PredictionEvent>>

  /** Oldest first. `before` is a moment, for the candles that came before it. */
  candles: (
    market: MarketLike,
    timeframe: Timeframe,
    range?: { limit?: number; before?: number },
  ) => Promise<Array<Candle>>
  ticker: (market: MarketLike) => Promise<Ticker>
  /** Every market at once, by the exchange's own names. */
  tickers: () => Promise<Map<string, Ticker>>
  book: (market: MarketLike) => Promise<Book>
  trades: (market: MarketLike) => Promise<Array<Trade>>
  fundings: () => Promise<Array<Funding>>
  /** Oldest first. */
  pastFundings: (
    market: MarketLike,
    limit?: number,
  ) => Promise<Array<PastFunding>>
  /** How much of one contract is held now. */
  openInterest: (market: MarketLike) => Promise<PastOpenInterest>
  /** One for each of the last hours, oldest first. */
  pastOpenInterest: (
    market: MarketLike,
    hours?: number,
  ) => Promise<Array<PastOpenInterest>>

  watchCandles: (
    market: MarketLike,
    timeframe: Timeframe,
    hear: Hear<CandleNews>,
    onState?: HearState,
  ) => Stop
  watchTicker: (
    market: MarketLike,
    hear: Hear<Ticker>,
    onState?: HearState,
  ) => Stop
  watchTrades: (
    market: MarketLike,
    hear: Hear<Array<Trade>>,
    onState?: HearState,
  ) => Stop
  watchBook: (market: MarketLike, hear: Hear<Book>, onState?: HearState) => Stop

  /**
   * Somebody's account. On the test network when this exchange is `paper`. A
   * `key` error when the key cannot be one, before anything is asked with it.
   *
   * A function is asked for the key before the first thing somebody wants from
   * the account, and what it throws is why it cannot be used.
   *
   * `region` is where the account was opened, for an exchange that is several
   * companies: a key of one is nobody at the others. The exchange's own when
   * left out.
   */
  connect: (account: {
    key: Key | (() => Promise<Key>)
    region?: string
  }) => Account

  /** Somebody declared another country. Connections move when that matters. */
  setRegion: (region: string | null) => void
  /** Closes everything. Nothing can be asked of this one afterwards. */
  close: () => void
}

const HOUR_MS = 3_600_000
/** A market nobody knows makes the list be fetched again, at most this often. */
const LIST_AGAIN_MS = 60_000
const DEFAULT_CANDLES = 300
const DEFAULT_EVENTS = 40
/** So many pages in a row with nothing in them, and that is where it began. */
const QUIET_PAGES = 8

export function createExchange(
  given: ExchangeFile,
  options: ExchangeOptions = {},
): Exchange {
  const file = options.paper ? { ...given, ...given.atPractice } : given
  const network = options.network ?? webNetwork
  const kinds = options.kinds ?? file.kinds
  const bookLevels = options.bookLevels ?? 500
  const where: Where = {
    region: options.region ?? null,
    paper: options.paper ?? false,
  }
  const pools = new Map<string, TopicPool>()
  /** All of them, those of accounts too, and what tells where each one is. */
  const everyPool = new Map<TopicPool, () => string>()
  const accounts = new Set<Account>()
  const watches = new Map<string, Shared<any>>()
  let closed = false

  const trouble = (
    kind: ConstructorParameters<typeof ExchangeError>[0],
    message: string,
    more?: ConstructorParameters<typeof ExchangeError>[3],
  ) => new ExchangeError(kind, file.id, message, more)

  const request = createAsker({ file, network, where: () => where })
  const ask: Asker = (question, sign) =>
    closed
      ? Promise.reject(trouble('closed', `${file.name} was closed`))
      : request(question, sign)

  if (options.paper && file.rest(where) === null) {
    throw trouble('refused', `${file.name} has no test network`)
  }

  const unreadable = (cause: unknown) =>
    trouble(
      'unreadable',
      `${file.name} answered in a way this version does not know`,
      { cause },
    )

  // Markets

  /** By where they came from: in another country that may be another one. */
  const lists = new Map<string, Omit<KeptMarkets, 'from'>>()
  const listing = new Map<string, Promise<Array<Market>>>()
  const listHome = () => file.rest(where) ?? ''
  const listed = () => lists.get(listHome()) ?? null

  const keep = (kept: KeptMarkets | null) => {
    if (kept && !lists.has(kept.from)) lists.set(kept.from, kept)
  }
  let keeping: Promise<void> | null = null
  if (options.markets instanceof Promise) {
    keeping = options.markets.then(keep, () => {})
  } else keep(options.markets ?? null)

  const fetchMarkets = (): Promise<Array<Market>> => {
    if (!file.markets) {
      const why = `${file.name} has more markets than it lists. Look for its events, or for one outcome`
      return Promise.reject(trouble('refused', why))
    }
    const from = listHome()
    const there = listing.get(from)
    if (there) return there
    const fetching = Promise.all(
      file.markets(kinds, !!network.isWebPage).map((each) => ask(each)),
    )
      .then((parts) => {
        const kept = { list: parts.flat(), at: Date.now(), from }
        lists.set(from, kept)
        options.onMarkets?.(kept)
        return kept.list
      })
      .finally(() => listing.delete(from))
    listing.set(from, fetching)
    return fetching
  }

  const markets = async (): Promise<Array<Market>> => {
    await keeping
    const here = listed()
    if (here && Date.now() - here.at <= HOUR_MS) return here.list
    try {
      return await fetchMarkets()
    } catch (error) {
      // An old list beats none.
      if (here) return here.list
      throw error
    }
  }

  /** By country as well, as the list is. */
  const outcomesAt = new Map<string, ReturnType<typeof createOutcomes>>()
  const outcomes = () => {
    const from = listHome()
    const there = outcomesAt.get(from)
    if (there) return there
    const made = createOutcomes(
      (file.outcomes?.named ?? []).map(
        (place) => (ids) => askAll(ask, place(ids), unreadable),
      ),
    )
    outcomesAt.set(from, made)
    return made
  }

  const nameOf = (name: MarketName | OutcomeName) => {
    if ('outcome' in name) return name.outcome
    const { base, quote, settle } = name
    return settle ? `${base}/${quote}:${settle}` : `${base}/${quote}`
  }

  const unlisted = (name: MarketName | OutcomeName) =>
    trouble('unlisted', `${file.name} does not have ${nameOf(name)}`)

  const { outcomeId = (name: string) => name } = options

  /** The market in the list we have. */
  const known = (name: MarketName | OutcomeName): Market | null => {
    if ('outcome' in name) {
      const id = outcomeId(name.outcome)
      if (!(id instanceof Promise)) {
        return id === null ? null : outcomes().known(id)
      }
      // `market` asks as well, and hears why it failed.
      id.catch(() => {})
      return null
    }
    const inList = (same: (a: string, b: string) => boolean) =>
      listed()?.list.find(
        (each) =>
          same(each.base, name.base) &&
          same(each.quote, name.quote) &&
          (name.settle === undefined || same(each.settle ?? '', name.settle)),
      )
    return (
      inList((a, b) => a === b) ??
      // kPEPE is KPEPE to an app that writes everything large.
      inList((a, b) => a.toUpperCase() === b.toUpperCase()) ??
      null
    )
  }

  const market = async (name: MarketName | OutcomeName): Promise<Market> => {
    if ('outcome' in name) {
      const id = await outcomeId(name.outcome)
      const [here] = id === null ? [] : await outcomes().find([id])
      if (here) return here
      throw unlisted(name)
    }
    if (!listed()) await keeping
    const here = known(name)
    const age = Date.now() - (listed()?.at ?? 0)
    if (here) {
      // Fresh prices do not wait for a fresh list.
      if (age > HOUR_MS) void markets().catch(() => {})
      return here
    }
    if (age > LIST_AGAIN_MS) await fetchMarkets()
    const found = known(name)
    if (found) return found
    throw unlisted(name)
  }

  /** Those of these names that it has, or its whole list where it has one. */
  const named = (ids: Array<string>): Promise<Array<Market>> =>
    file.outcomes ? outcomes().find(ids) : markets()

  const find = async (which: MarketLike): Promise<Market> =>
    'id' in which ? which : market(which)

  /**
   * Good enough to look at: a chart does not wait for the list. The list is on
   * its way all the same, for whatever is asked next.
   */
  const guess = (name: MarketName | OutcomeName): Market | null => {
    if ('outcome' in name || listed()) return null
    const guessed = file.guess?.(name.base, name.quote, name.settle)
    if (!guessed || !kinds.includes(guessed.kind)) return null
    void markets().catch(() => {})
    return guessed
  }

  const findToRead = async (which: MarketLike): Promise<Market> => {
    if ('id' in which) return which
    if (!listed()) await keeping
    return guess(which) ?? market(which)
  }

  // Requests

  /**
   * Goes back page by page, oldest first. A page can be short for a market that
   * was quiet, so only an empty one is the beginning, and where a page is a
   * stretch of time (`spanMs`) only a few in a row. `more` is how many are asked
   * for beyond what should do.
   */
  const pagesBack = async <T extends { ts: number }>(
    page: (page: Page) => Ask<Array<T>> | null,
    perAsk: (before: number | null) => number,
    limit: number,
    until: number | null,
    more: number,
    spanMs?: number,
  ): Promise<Array<T>> => {
    let before = until
    let all: Array<T> = []
    const afterFirst = Math.max(limit - perAsk(until), 0)
    let pages = 1 + Math.ceil(afterFirst / perAsk(until ?? 0)) + more
    let quiet = 0
    for (let asked = 0; asked < pages && all.length < limit; asked++) {
      const wanted = Math.min(limit - all.length, perAsk(before))
      const question = page({ limit: wanted, before })
      if (!question) break
      const older = (await ask(question))
        .filter(({ ts }) => before === null || ts < before)
        .sort((a, b) => a.ts - b.ts)
      if (older.length === 0) {
        if (!spanMs || before === null || quiet === QUIET_PAGES) break
        quiet++
        pages++
        before -= wanted * spanMs
        continue
      }
      quiet = 0
      all = [...older, ...all]
      before = older[0].ts
    }
    return all.slice(-limit)
  }

  const candlePages = async (
    of: Market,
    timeframe: Timeframe,
    limit: number,
    until: number | null,
    more: number,
  ): Promise<Array<Candle>> => {
    const { candlesPerAsk } = file
    const pages = await pagesBack(
      (range) => file.candles(of, timeframe, range),
      typeof candlesPerAsk === 'number'
        ? () => candlesPerAsk
        : (before) => candlesPerAsk(timeframe, before),
      limit,
      until,
      more,
      file.pagesAreTime && SPAN_MS[timeframe],
    )
    return scaleCandles(pages, of)
  }

  /** What candles of this length are made of. */
  const sourceOf = (timeframe: Timeframe, of?: Market): Timeframe => {
    const own = of && file.foldsOf?.(of)?.[timeframe]
    const source = own ?? file.folds?.[timeframe] ?? timeframe
    if (file.timeframes[source]) return source
    throw trouble('unlisted', `${file.name} has no ${timeframe} candles`)
  }

  const candles: Exchange['candles'] = async (which, timeframe, range = {}) => {
    const { limit = DEFAULT_CANDLES, before = null } = range
    sourceOf(timeframe)
    const of = await findToRead(which)
    const source = sourceOf(timeframe, of)
    if (source === timeframe) return candlePages(of, source, limit, before, 2)
    // One more, as the first one may begin before the parts we get.
    const each = SPAN_MS[timeframe] / SPAN_MS[source]
    const wanted = (limit + 1) * each
    const parts = await candlePages(of, source, wanted, before, 2)
    return foldCandles(parts, timeframe, file.daysBegin).slice(-limit)
  }

  const cannot = (what: string) =>
    trouble('refused', `${file.name} does not say its ${what}`)

  // Watching

  /** Finds the connections a topic belongs on, among `among`. */
  const poolIn =
    (
      among: Map<string, TopicPool>,
      from: Where = where,
      own: {
        ask?: Asker
        sign?: Signer
        signIn?: (rule: SocketRule) => string
      } = {},
    ) =>
    ({ socket }: Pick<Topic, 'socket'>): TopicPool => {
      const name = socket ?? Object.keys(file.sockets)[0]
      const there = among.get(name)
      if (there) return there
      const rule = file.sockets[name]
      const { ask: asks = ask, sign, signIn } = own
      const made = new TopicPool({
        exchange: file.id,
        rule,
        network,
        address: async (): Promise<SocketAddress> => {
          const address = rule.url(from)
          return typeof address === 'string'
            ? { url: address }
            : asks(address, address.signed ? sign : undefined)
        },
        keep: async ({ keep }) => {
          if (keep) await asks(keep, keep.signed ? sign : undefined)
        },
        ...(signIn && rule.signIn ? { signIn: () => signIn(rule) } : {}),
        onLatency: options.onLatency,
        onTrouble: options.onTrouble,
      })
      among.set(name, made)
      everyPool.set(made, () => JSON.stringify(rule.url(from)))
      return made
    }

  const deps = {
    file,
    ask,
    pool: poolIn(pools),
    refused: (said: string) =>
      trouble('refused', `${file.name} will not send this`, { said }),
  }

  /** Connections for prices that somebody asks for once. */
  const listening = { ...deps, pool: poolIn(new Map()) }
  let heard: Promise<unknown> = Promise.resolve()
  /** One after the other: who is there already does not hear the first word. */
  const hear = (list: Array<Market>): Promise<Map<string, Ticker>> => {
    const mine = heard.then(() => {
      if (closed) throw trouble('closed', `${file.name} was closed`)
      return hearPrices(listening, list)
    })
    heard = mine.catch(() => {})
    return mine.catch((error: unknown) => {
      if (isExchangeError(error)) throw error
      throw trouble('network', `${file.name} could not be reached`, {
        cause: error,
      })
    })
  }

  const watch = <T>(
    which: MarketLike,
    name: string,
    source: (of: Market) => Source<T>,
    hear: Hear<T>,
    onState?: HearState,
  ): Stop => {
    if (closed) throw trouble('closed', `${file.name} was closed`)
    let stop: Stop | null = null
    const start = (of: Market): void => {
      const key = `${name} ${of.kind} ${of.id}`
      let shared = watches.get(key) as Shared<T> | undefined
      if (!shared) {
        shared = new Shared<T>(source(of), () => watches.delete(key))
        watches.set(key, shared)
      }
      stop = shared.add(hear, onState)
    }
    const here = 'id' in which ? which : (known(which) ?? guess(which))
    if (here) {
      start(here)
    } else {
      const name = which
      onState?.({ is: 'starting' })
      stop = keepAsking(() => market(name), {
        got: start,
        failed: (error, retryInMs) => {
          if (mayPass(error) || !isExchangeError(error)) {
            onState?.({ is: 'waiting', retryInMs, error, since: 0 })
          } else onState?.({ is: 'refused', error })
        },
      })
    }
    return () => {
      stop?.()
      stop = null
    }
  }

  // Accounts

  const connect: Exchange['connect'] = ({ key: given, region }) => {
    if (closed) throw trouble('closed', `${file.name} was closed`)
    const { account: rules } = file
    if (!rules)
      throw trouble('refused', `${file.name} takes no orders from here`)
    const checked = (one: Key): Key => {
      const missing = rules.keyFields.find((field) => !one[field])
      const wrong = missing
        ? `A key for ${file.name} needs its ${missing}`
        : rules.keyTrouble?.(one)
      if (wrong) throw trouble('key', wrong)
      return one
    }
    const isLater = typeof given === 'function'
    /** With what `about` says, once that was asked. */
    let key = isLater ? {} : checked(given)

    /** Its own country does not move when somebody goes on a trip. */
    const home: Where = region === undefined ? where : { ...where, region }
    let lastMoment = 0
    const moment = () => (lastMoment = Math.max(Date.now(), lastMoment + 1))
    // Without the reason, which could have the key in it.
    const cannotSign = () =>
      trouble('key', `This key for ${file.name} cannot sign`)
    const sign: Signer = async (question) => {
      const barred = network.isWebPage && rules.needsApp?.(home)
      if (barred) {
        throw trouble(
          'needs-app',
          `${file.name} lets no web page into ${barred}`,
        )
      }
      try {
        return await rules.sign(question, key, moment(), home)
      } catch {
        throw cannotSign()
      }
    }
    const signIn = (rule: SocketRule): string => {
      try {
        return rule.signIn?.(key, moment(), home) ?? ''
      } catch {
        throw cannotSign()
      }
    }
    /** What the exchange said of a key it does not want to see again so soon. */
    let wrongKey: { error: ExchangeError; until: number } | null = null
    const askWithKey: Asker = async (question, by) => {
      if (by && wrongKey && Date.now() < wrongKey.until) throw wrongKey.error
      try {
        return await ask(question, by)
      } catch (error) {
        if (isExchangeError(error) && error.kind === 'key') {
          const { retryAfterMs } = error
          if (retryAfterMs) {
            wrongKey = { error, until: Date.now() + retryAfterMs }
          }
        }
        throw error
      }
    }
    const own = new Map<string, TopicPool>()
    const asks = rules.inTurn ? inTurn(askWithKey) : askWithKey
    const mode = where.paper ? 'paper' : 'live'
    const onClose = (): void => {
      accounts.delete(account)
      for (const each of own.values()) {
        each.close()
        everyPool.delete(each)
      }
    }
    const open = (of: AccountFile) => {
      if (where.paper && rules.tryOut && !of.tryOut) {
        // It would be a real one.
        throw trouble('refused', `${file.name} takes no paper order from here`)
      }
      return createAccount({
        name: file.name,
        file: of,
        key,
        mode,
        kinds,
        ask: asks,
        refusal: (answer) => file.refusal?.(200, answer) ?? null,
        sign,
        trouble,
        named,
        isAskedEach: file.outcomes !== undefined,
        find,
        book: async (of, levels = 1) =>
          fullBook(await ask({ ...file.book(of), urgent: true }), of, levels),
        pool: poolIn(own, home, { ask: asks, sign, signIn }),
        onTrouble: options.onTrouble,
        onClose,
      })
    }
    const { otherKind } = rules
    const isOther = otherKind?.is(home) ?? false
    const ofKind = (other: boolean) =>
      other && otherKind ? otherKind.file : rules
    const askFor = async (): Promise<Key> => {
      if (typeof given !== 'function') return key
      try {
        return checked(await given())
      } catch (error) {
        if (isExchangeError(error)) throw error
        throw trouble(
          'key',
          error instanceof Error ? error.message : String(error),
          { cause: error },
        )
      }
    }
    /** Asks what its requests have to repeat, each with what was said before. */
    const learn = async (of: AccountFile): Promise<void> => {
      for (const about of of.about ?? []) {
        const question = about(key)
        if (!question) continue
        const one = <T>(each: Ask<T>) => asks(each, each.signed && sign)
        const said = await ('asks' in question
          ? askAll(one, question, unreadable)
          : one(question))
        if (typeof said === 'string') throw trouble('no-account', said)
        key = { ...key, ...said }
      }
    }
    const isClear = typeof isOther === 'boolean'
    const account =
      isLater || !isClear || ofKind(isOther).about
        ? createLater({
            mode,
            open: async () => {
              key = await askFor()
              const of = ofKind(isClear ? isOther : await asks(isOther, sign))
              await learn(of)
              return open(of)
            },
            closed: () => trouble('closed', 'This account was closed'),
            odd: (cause) =>
              trouble('refused', `${file.name} was not asked`, { cause }),
            onClose,
          })
        : open(ofKind(isOther))
    accounts.add(account)
    return account
  }

  return {
    id: file.id,
    name: file.name,
    timeframes: (Object.keys(SPAN_MS) as Array<Timeframe>).filter(
      (each) => file.timeframes[file.folds?.[each] ?? each] !== undefined,
    ),
    markets,
    market,
    events: async (wanted, limit = DEFAULT_EVENTS) => {
      if (!file.outcomes) {
        throw trouble('refused', `${file.name} has nothing to bet on`)
      }
      return askAll(ask, file.outcomes.events(wanted, limit), unreadable)
    },
    candles,
    ticker: async (which) => {
      const of = await findToRead(which)
      if (file.hearsTickers) {
        const heard = (await hear([of])).get(of.id)
        if (heard) return heard
        throw trouble('unlisted', `${file.name} has no price for ${of.id}`)
      }
      if (!file.ticker) {
        const inAll = (await tickers()).get(of.id)
        if (inAll) return inAll
        throw trouble('unlisted', `${file.name} has no price for ${of.id}`)
      }
      const ticker = fullTicker(file, await ask(file.ticker(of)), of)
      if (ticker) return ticker
      throw trouble('unlisted', `${file.name} has no price for ${of.id}`)
    },
    tickers: () => tickers(),
    book: async (which) => {
      const of = await findToRead(which)
      return fullBook(await ask(file.book(of)), of, bookLevels)
    },
    trades: async (which) => {
      const of = await findToRead(which)
      if (!file.trades) throw cannot('last trades')
      return readTrades(await ask(file.trades(of)), of)
    },
    fundings: async () => {
      if (!file.fundings) throw cannot('funding')
      return askAll(ask, file.fundings(), unreadable)
    },
    pastFundings: async (which, limit = 100) => {
      const of = await find(which)
      if (!file.pastFundings) throw cannot('past funding')
      const page = file.pastFundings
      return pagesBack(
        (range) => page(of, range),
        () => file.pastFundingsPerAsk ?? limit,
        limit,
        null,
        0,
      )
    },
    openInterest: async (which) => {
      const of = await find(which)
      if (!file.openInterest) throw cannot('open interest')
      const { openInterest, ts } = await ask(file.openInterest(of))
      return { openInterest: times(openInterest, of.contractSize), ts }
    },
    pastOpenInterest: async (which, hours = 24) => {
      const of = await find(which)
      if (!file.pastOpenInterest) throw cannot('past open interest')
      const past = await ask(file.pastOpenInterest(of, hours))
      return past
        .map(({ openInterest, ts }) => ({
          openInterest: times(openInterest, of.contractSize),
          ts,
        }))
        .sort((a, b) => a.ts - b.ts)
    },
    watchCandles: (which, timeframe, hear, onState) => {
      sourceOf(timeframe)
      return watch(
        which,
        `candles ${timeframe}`,
        (of) => {
          const source = sourceOf(timeframe, of)
          // No page more than needed: a chart of a young coin is not worth
          // another request each time somebody looks at it.
          const past = (limit: number) =>
            candlePages(of, source, limit, null, 0)
          const bars = file.asksEveryMs
            ? askedCandles
            : file.watchCandles
              ? candleSource
              : tradedSource
          return source === timeframe
            ? bars(deps, of, timeframe, past)
            : foldedSource(
                { timeframe, source, daysBegin: file.daysBegin },
                (wanted) => bars(deps, of, source, past, wanted),
              )
        },
        hear,
        onState,
      )
    },
    watchTicker: (which, hear, onState) =>
      watch(
        which,
        'ticker',
        (of) =>
          file.asksEveryMs ? askedTicker(deps, of) : tickerSource(deps, of),
        hear,
        onState,
      ),
    watchTrades: (which, hear, onState) => {
      const { asksEveryMs, trades, watchTrades } = file
      if (!watchTrades && !(asksEveryMs && trades)) throw cannot('trades')
      const source = (of: Market) =>
        watchTrades
          ? tradeSource(deps, of, watchTrades(of))
          : askedTrades(deps, of)
      return watch(which, 'trades', source, hear, onState)
    },
    watchBook: (which, hear, onState) =>
      watch(
        which,
        'book',
        (of) =>
          file.asksEveryMs
            ? askedBook(deps, of, bookLevels)
            : bookSource(deps, of, bookLevels),
        hear,
        onState,
      ),
    connect,
    setRegion: (region) => {
      if (region === where.region) return
      const before = [...everyPool].map(
        ([each, address]) => [each, address, address()] as const,
      )
      where.region = region
      for (const [each, address, was] of before) {
        if (address() !== was) each.restart()
      }
    },
    close: () => {
      if (closed) return
      closed = true
      for (const each of [...accounts]) each.close()
      for (const each of watches.values()) each.end()
      watches.clear()
      for (const each of everyPool.keys()) each.close()
      everyPool.clear()
      pools.clear()
    },
  }

  async function tickers(): Promise<Map<string, Ticker>> {
    if (file.hearsTickers) {
      return hear((await markets()).filter(({ open }) => open))
    }
    if (!file.tickers) throw cannot('prices at once')
    const [said, all] = await Promise.all([
      askAll(ask, file.tickers(kinds), unreadable),
      markets(),
    ])
    const byId = new Map(all.map((each) => [each.id, each]))
    const found = new Map<string, Ticker>()
    for (const { id, ticker } of said) {
      const full = fullTicker(file, ticker, byId.get(id) ?? null)
      if (full) found.set(id, full)
    }
    return found
  }
}
