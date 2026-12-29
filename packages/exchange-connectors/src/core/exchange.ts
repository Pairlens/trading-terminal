// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * An exchange somebody can use: a file that describes one, brought to life.
 */

import { ExchangeError, isExchangeError, mayPass } from '../errors'
import { SPAN_MS } from '../format'
import { webNetwork } from '../network'
import { createAccount } from './account'
import { createAsker } from './asker'
import { TopicPool } from './pool'
import {
  Shared,
  bookSource,
  candleSource,
  fullBook,
  fullTicker,
  keepAsking,
  scaleCandles,
  scaleTrades,
  tickerSource,
  tradeSource,
} from './watch'
import type { Account } from './account'
import type { Asker, Signer } from './asker'
import type {
  Ask,
  ExchangeFile,
  Page,
  SocketAddress,
  Topic,
  Where,
} from '../format'
import type { Network } from '../network'
import type {
  Book,
  Candle,
  CandleNews,
  Funding,
  Key,
  Market,
  PastFunding,
  Ticker,
  Timeframe,
  Trade,
} from '../types'
import type { Hear, HearState, Source } from './watch'

/** A list of markets and when it came. */
export type KeptMarkets = { list: Array<Market>; at: number }

export type ExchangeOptions = {
  /** How to reach the internet. What the platform has built in when left out. */
  network?: Network
  /** The country the user declared, as two letters. */
  region?: string | null
  /** The exchange's own test network or demo account. */
  paper?: boolean
  /**
   * The list of markets as it was the last time, so nothing waits for a new
   * one. A new one is still fetched when this is older than an hour. It may
   * still be on its way, out of a file or a browser's storage.
   */
  markets?: KeptMarkets | Promise<KeptMarkets | null>
  /** Hears about every new list, to keep it for the next start. */
  onMarkets?: (list: Array<Market>, at: number) => void
  /** Levels on each side of a book. 500 when left out. */
  bookLevels?: number
  /** The time between a ping and its answer, in milliseconds. */
  onLatency?: (ms: number) => void
  /** Something went wrong that nobody was waiting for. For a log. */
  onTrouble?: (error: ExchangeError) => void
}

export type MarketName = { base: string; quote: string; settle?: string }

/** A market from the list, or its name to look it up. */
export type MarketLike = Market | MarketName

/** Ends a watch. Calling it twice does no harm. */
export type Stop = () => void

export type Exchange = {
  readonly id: string
  readonly name: string
  readonly timeframes: Array<Timeframe>

  /** Everything it lists. Asks again when the list is older than an hour. */
  markets: () => Promise<Array<Market>>
  /** One market. An `unlisted` error when it does not have it. */
  market: (name: MarketName) => Promise<Market>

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
   */
  connect: (account: { key: Key }) => Account

  /** Somebody declared another country. Connections move when that matters. */
  setRegion: (region: string | null) => void
  /** Closes everything. Nothing can be asked of this one afterwards. */
  close: () => void
}

const HOUR_MS = 3_600_000
/** A market nobody knows makes the list be fetched again, at most this often. */
const LIST_AGAIN_MS = 60_000
const DEFAULT_CANDLES = 300

export function createExchange(
  file: ExchangeFile,
  options: ExchangeOptions = {},
): Exchange {
  const network = options.network ?? webNetwork
  const bookLevels = options.bookLevels ?? 500
  const where: Where = {
    region: options.region ?? null,
    paper: options.paper ?? false,
  }
  const pools = new Map<string, TopicPool>()
  /** All of them, those of accounts too, by the name of their socket. */
  const everyPool = new Map<TopicPool, string>()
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

  // Markets

  let list: Array<Market> | null = null
  let listAt = 0
  let listing: Promise<Array<Market>> | null = null

  const keep = (kept: KeptMarkets | null) => {
    if (!kept || list) return
    list = kept.list
    listAt = kept.at
  }
  let keeping: Promise<void> | null = null
  if (options.markets instanceof Promise) {
    keeping = options.markets.then(keep, () => {})
  } else keep(options.markets ?? null)

  const fetchMarkets = (): Promise<Array<Market>> => {
    listing ??= Promise.all(file.markets().map((each) => ask(each)))
      .then((parts) => {
        list = parts.flat()
        listAt = Date.now()
        options.onMarkets?.(list, listAt)
        return list
      })
      .finally(() => {
        listing = null
      })
    return listing
  }

  const markets = async (): Promise<Array<Market>> => {
    await keeping
    if (!list || Date.now() - listAt > HOUR_MS) {
      try {
        return await fetchMarkets()
      } catch (error) {
        // An old list beats none.
        if (!list) throw error
      }
    }
    return list
  }

  const nameOf = ({ base, quote, settle }: MarketName) =>
    settle ? `${base}/${quote}:${settle}` : `${base}/${quote}`

  /** The market in the list we have, or one the file is sure about. */
  const known = (name: MarketName): Market | null => {
    const inList = (same: (a: string, b: string) => boolean) =>
      list?.find(
        (each) =>
          same(each.base, name.base) &&
          same(each.quote, name.quote) &&
          (name.settle === undefined || same(each.settle ?? '', name.settle)),
      )
    if (!list) return file.guess?.(name.base, name.quote, name.settle) ?? null
    return (
      inList((a, b) => a === b) ??
      // kPEPE is KPEPE to an app that writes everything large.
      inList((a, b) => a.toUpperCase() === b.toUpperCase()) ??
      null
    )
  }

  const market = async (name: MarketName): Promise<Market> => {
    if (!list) await keeping
    const here = known(name)
    if (here) {
      // Fresh prices do not wait for a fresh list.
      if (list && Date.now() - listAt > HOUR_MS) void markets().catch(() => {})
      return here
    }
    const age = Date.now() - listAt
    if (!list || age > LIST_AGAIN_MS) await fetchMarkets()
    const found = known(name)
    if (found) return found
    throw trouble('unlisted', `${file.name} does not have ${nameOf(name)}`)
  }

  const find = async (which: MarketLike): Promise<Market> =>
    'id' in which ? which : market(which)

  // Requests

  /**
   * Goes back page by page, oldest first. A page can be short for a market that
   * was quiet, so only an empty one is the beginning. `more` is how many are
   * asked for beyond what should do.
   */
  const pagesBack = async <T extends { ts: number }>(
    page: (page: Page) => Ask<Array<T>>,
    perAsk: number,
    limit: number,
    until: number | null,
    more: number,
  ): Promise<Array<T>> => {
    let before = until
    let all: Array<T> = []
    const pages = Math.ceil(limit / perAsk) + more
    for (let asked = 0; asked < pages && all.length < limit; asked++) {
      const wanted = Math.min(limit - all.length, perAsk)
      const older = (await ask(page({ limit: wanted, before })))
        .filter(({ ts }) => before === null || ts < before)
        .sort((a, b) => a.ts - b.ts)
      if (older.length === 0) break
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
  ): Promise<Array<Candle>> =>
    scaleCandles(
      await pagesBack(
        (range) => file.candles(of, timeframe, range),
        file.candlesPerAsk,
        limit,
        until,
        more,
      ),
      of,
    )

  const candles: Exchange['candles'] = async (which, timeframe, range = {}) => {
    if (!file.timeframes[timeframe]) {
      throw trouble('unlisted', `${file.name} has no ${timeframe} candles`)
    }
    const { limit = DEFAULT_CANDLES, before = null } = range
    return candlePages(await find(which), timeframe, limit, before, 2)
  }

  const cannot = (what: string) =>
    trouble('refused', `${file.name} does not say its ${what}`)

  // Watching

  /** Finds the connections a topic belongs on, among `among`. */
  const poolIn =
    (among: Map<string, TopicPool>) =>
    (topic: Topic): TopicPool => {
      const name = topic.socket ?? Object.keys(file.sockets)[0]
      const there = among.get(name)
      if (there) return there
      const rule = file.sockets[name]
      const made = new TopicPool({
        exchange: file.id,
        rule,
        network,
        address: async (): Promise<SocketAddress> => {
          const address = rule.url(where)
          return typeof address === 'string' ? { url: address } : ask(address)
        },
        onLatency: options.onLatency,
        onTrouble: options.onTrouble,
      })
      among.set(name, made)
      everyPool.set(made, name)
      return made
    }

  const deps = {
    file,
    ask,
    pool: poolIn(pools),
    refused: (said: string) =>
      trouble('refused', `${file.name} will not send this`, { said }),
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
    const here = 'id' in which ? which : known(which)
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

  const connect: Exchange['connect'] = ({ key }) => {
    if (closed) throw trouble('closed', `${file.name} was closed`)
    const { account: rules } = file
    if (!rules)
      throw trouble('refused', `${file.name} takes no orders from here`)
    const missing = rules.keyFields.find((field) => !key[field])
    const wrong = missing
      ? `A key for ${file.name} needs its ${missing}`
      : rules.keyTrouble?.(key)
    if (wrong) throw trouble('key', wrong)

    let lastMoment = 0
    const sign: Signer = async (question) => {
      lastMoment = Math.max(Date.now(), lastMoment + 1)
      try {
        return await rules.sign(question, key, lastMoment, where)
      } catch {
        // Without the reason, which could have the key in it.
        throw trouble('key', `This key for ${file.name} cannot sign`)
      }
    }
    const own = new Map<string, TopicPool>()
    const account = createAccount({
      name: file.name,
      file: rules,
      key,
      mode: where.paper ? 'paper' : 'live',
      ask,
      sign,
      trouble,
      markets,
      find,
      book: async (of) =>
        fullBook(await ask({ ...file.book(of), urgent: true }), of, 1),
      pool: poolIn(own),
      onTrouble: options.onTrouble,
      onClose: () => {
        accounts.delete(account)
        for (const each of own.values()) {
          each.close()
          everyPool.delete(each)
        }
      },
    })
    accounts.add(account)
    return account
  }

  return {
    id: file.id,
    name: file.name,
    timeframes: (Object.keys(SPAN_MS) as Array<Timeframe>).filter(
      (each) => file.timeframes[each] !== undefined,
    ),
    markets,
    market,
    candles,
    ticker: async (which) => {
      const of = await find(which)
      if (!file.ticker) {
        const inAll = (await tickers()).get(of.id)
        if (inAll) return inAll
        throw trouble('unlisted', `${file.name} has no price for ${of.id}`)
      }
      const ticker = fullTicker(await ask(file.ticker(of)), of)
      if (ticker) return ticker
      throw trouble('unlisted', `${file.name} has no price for ${of.id}`)
    },
    tickers: () => tickers(),
    book: async (which) => {
      const of = await find(which)
      return fullBook(await ask(file.book(of)), of, bookLevels)
    },
    trades: async (which) => {
      const of = await find(which)
      if (!file.trades) throw cannot('last trades')
      const all = await ask(file.trades(of))
      return scaleTrades(all, of).sort((a, b) => a.ts - b.ts)
    },
    fundings: async () => {
      if (!file.fundings) throw cannot('funding')
      return ask(file.fundings())
    },
    pastFundings: async (which, limit = 100) => {
      const of = await find(which)
      if (!file.pastFundings) throw cannot('past funding')
      const page = file.pastFundings
      return pagesBack(
        (range) => page(of, range),
        file.pastFundingsPerAsk ?? limit,
        limit,
        null,
        0,
      )
    },
    watchCandles: (which, timeframe, hear, onState) => {
      if (!file.timeframes[timeframe]) {
        throw trouble('unlisted', `${file.name} has no ${timeframe} candles`)
      }
      return watch(
        which,
        `candles ${timeframe}`,
        (of) =>
          // No page more than needed: a chart of a young coin is not worth
          // another request each time somebody looks at it.
          candleSource(deps, of, timeframe, (limit) =>
            candlePages(of, timeframe, limit, null, 0),
          ),
        hear,
        onState,
      )
    },
    watchTicker: (which, hear, onState) =>
      watch(which, 'ticker', (of) => tickerSource(deps, of), hear, onState),
    watchTrades: (which, hear, onState) =>
      watch(which, 'trades', (of) => tradeSource(deps, of), hear, onState),
    watchBook: (which, hear, onState) =>
      watch(
        which,
        'book',
        (of) => bookSource(deps, of, bookLevels),
        hear,
        onState,
      ),
    connect,
    setRegion: (region) => {
      if (region === where.region) return
      const addressOf = (name: string) =>
        JSON.stringify(file.sockets[name].url(where))
      const before = new Map(
        [...everyPool.values()].map((name) => [name, addressOf(name)]),
      )
      where.region = region
      for (const [each, name] of everyPool) {
        if (addressOf(name) !== before.get(name)) each.restart()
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
    if (!file.tickers) throw cannot('prices at once')
    const [said, all] = await Promise.all([ask(file.tickers()), markets()])
    const byId = new Map(all.map((each) => [each.id, each]))
    const found = new Map<string, Ticker>()
    for (const { id, ticker } of said) {
      const full = fullTicker(ticker, byId.get(id) ?? null)
      if (full) found.set(id, full)
    }
    return found
  }
}
