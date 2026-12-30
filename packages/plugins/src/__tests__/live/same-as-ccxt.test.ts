// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An exchange that has moved to our own library, asked through both.
 *
 * ccxt's file for it stays for one release as the way back, and as long as it
 * is there it is the answer key: the same candles, the same trades, and the
 * same order book at the same millisecond. When the file goes, its row here
 * goes with it.
 *
 * Network-bound, so only with `PAIRLENS_LIVE_CONNECTORS=1`. Part of the
 * nightly run (`scripts/nightly/live.ts`, part `exchanges`).
 */
import { describe, expect, it } from 'bun:test'
import { createCcxtConnectorPlugin } from '../../ccxt-connector'
import {
  binanceCcxtVenue,
  binanceMarketConnectorManifest as binanceOnCcxt,
} from '../../ccxt-connector/venues/binance'
import {
  bybitMarketConnectorManifest as bybitOnCcxt,
  createBybitMarketConnectorPlugin as createBybitOnCcxt,
} from '../../ccxt-connector/venues/bybit'
import {
  coinbaseMarketConnectorManifest as coinbaseOnCcxt,
  createCoinbaseMarketConnectorPlugin as createCoinbaseOnCcxt,
} from '../../ccxt-connector/venues/coinbase'
import {
  createGateMarketConnectorPlugin as createGateOnCcxt,
  gateMarketConnectorManifest as gateOnCcxt,
} from '../../ccxt-connector/venues/gate'
import {
  bitfinexMarketConnectorManifest as bitfinexOnCcxt,
  createBitfinexMarketConnectorPlugin as createBitfinexOnCcxt,
} from '../../ccxt-connector/venues/bitfinex'
import {
  bitgetMarketConnectorManifest as bitgetOnCcxt,
  createBitgetMarketConnectorPlugin as createBitgetOnCcxt,
} from '../../ccxt-connector/venues/bitget'
import {
  createUpbitMarketConnectorPlugin as createUpbitOnCcxt,
  upbitMarketConnectorManifest as upbitOnCcxt,
} from '../../ccxt-connector/venues/upbit'
import {
  bitvavoMarketConnectorManifest as bitvavoOnCcxt,
  createBitvavoMarketConnectorPlugin as createBitvavoOnCcxt,
} from '../../ccxt-connector/venues/bitvavo'
import {
  createCryptocomMarketConnectorPlugin as createCryptocomOnCcxt,
  cryptocomMarketConnectorManifest as cryptocomOnCcxt,
} from '../../ccxt-connector/venues/cryptocom'
import {
  createHtxMarketConnectorPlugin as createHtxOnCcxt,
  htxMarketConnectorManifest as htxOnCcxt,
} from '../../ccxt-connector/venues/htx'
import {
  createMexcMarketConnectorPlugin as createMexcOnCcxt,
  mexcMarketConnectorManifest as mexcOnCcxt,
} from '../../ccxt-connector/venues/mexc'
import { createCcxtFuturesConnectorPlugin } from '../../ccxt-futures-connector'
import {
  binanceFuturesCcxtVenue,
  binanceFuturesMarketConnectorManifest as binanceFuturesOnCcxt,
} from '../../ccxt-futures-connector/venues/binance-futures'
import {
  bybitFuturesMarketConnectorManifest as bybitFuturesOnCcxt,
  createBybitFuturesMarketConnectorPlugin as createBybitFuturesOnCcxt,
} from '../../ccxt-futures-connector/venues/bybit-futures'
import {
  createKrakenFuturesMarketConnectorPlugin as createKrakenFuturesOnCcxt,
  krakenFuturesMarketConnectorManifest as krakenFuturesOnCcxt,
} from '../../ccxt-futures-connector/venues/kraken-futures'
import {
  createKucoinFuturesMarketConnectorPlugin as createKucoinFuturesOnCcxt,
  kucoinFuturesMarketConnectorManifest as kucoinFuturesOnCcxt,
} from '../../ccxt-futures-connector/venues/kucoin-futures'
import {
  createOkxFuturesMarketConnectorPlugin as createOkxFuturesOnCcxt,
  okxFuturesMarketConnectorManifest as okxFuturesOnCcxt,
} from '../../ccxt-futures-connector/venues/okx-futures'
import {
  createKrakenMarketConnectorPlugin as createKrakenOnCcxt,
  krakenMarketConnectorManifest as krakenOnCcxt,
} from '../../ccxt-connector/venues/kraken'
import {
  createKucoinMarketConnectorPlugin as createKucoinOnCcxt,
  kucoinMarketConnectorManifest as kucoinOnCcxt,
} from '../../ccxt-connector/venues/kucoin'
import {
  createOkxMarketConnectorPlugin as createOkxOnCcxt,
  okxMarketConnectorManifest as okxOnCcxt,
} from '../../ccxt-connector/venues/okx'
import {
  binanceFuturesMarketConnectorManifest,
  binanceMarketConnectorManifest,
  createBinanceFuturesMarketConnectorPlugin,
  createBinanceMarketConnectorPlugin,
} from '../../exchange-connector/binance'
import {
  bybitFuturesMarketConnectorManifest,
  bybitMarketConnectorManifest,
  createBybitFuturesMarketConnectorPlugin,
  createBybitMarketConnectorPlugin,
} from '../../exchange-connector/bybit'
import {
  coinbaseMarketConnectorManifest,
  createCoinbaseMarketConnectorPlugin,
} from '../../exchange-connector/coinbase'
import {
  createGateMarketConnectorPlugin,
  gateMarketConnectorManifest,
} from '../../exchange-connector/gate'
import {
  bitfinexMarketConnectorManifest,
  createBitfinexMarketConnectorPlugin,
} from '../../exchange-connector/bitfinex'
import {
  createUpbitMarketConnectorPlugin,
  upbitMarketConnectorManifest,
} from '../../exchange-connector/upbit'
import {
  bitvavoMarketConnectorManifest,
  createBitvavoMarketConnectorPlugin,
} from '../../exchange-connector/bitvavo'
import {
  bitgetMarketConnectorManifest,
  createBitgetMarketConnectorPlugin,
} from '../../exchange-connector/bitget'
import {
  createCryptocomMarketConnectorPlugin,
  cryptocomMarketConnectorManifest,
} from '../../exchange-connector/cryptocom'
import {
  createHtxMarketConnectorPlugin,
  htxMarketConnectorManifest,
} from '../../exchange-connector/htx'
import {
  createMexcMarketConnectorPlugin,
  mexcMarketConnectorManifest,
} from '../../exchange-connector/mexc'
import {
  createKrakenFuturesMarketConnectorPlugin,
  createKrakenMarketConnectorPlugin,
  krakenFuturesMarketConnectorManifest,
  krakenMarketConnectorManifest,
} from '../../exchange-connector/kraken'
import {
  createKucoinFuturesMarketConnectorPlugin,
  createKucoinMarketConnectorPlugin,
  kucoinFuturesMarketConnectorManifest,
  kucoinMarketConnectorManifest,
} from '../../exchange-connector/kucoin'
import {
  createOkxFuturesMarketConnectorPlugin,
  createOkxMarketConnectorPlugin,
  okxFuturesMarketConnectorManifest,
  okxMarketConnectorManifest,
} from '../../exchange-connector/okx'
import { FRESH, FROM_US, SELECTED_DRIVERS, TO_BINANCE } from './drivers'
import type {
  Candle,
  OrderbookUpdate,
  TradesUpdate,
} from '@pairlens/market-engine/types'
import type {
  CapabilityId,
  PluginInstance,
} from '@pairlens/plugin-system/types'

const LIVE = process.env['PAIRLENS_LIVE_CONNECTORS'] === '1'
const ASKED = new Set(SELECTED_DRIVERS.map((driver) => driver.name))

/** How long both listen. A busy pair has hundreds of books in that time. */
const LISTEN_MS = 25_000
/** Fewer than this prove nothing. */
const ENOUGH_BOOKS = 20
/** How many books of the one have to be books of the other. It is 96% or more. */
const MOST = 0.85
/** The same where both get their changes in parcels, each at its own moments. */
const HALF = 0.5

type Moved = {
  name: string
  pair: string
  ours: () => PluginInstance
  ccxt: () => PluginInstance
  /**
   * ccxt says when a trade was told of, a few hundredths of a second after it.
   * Ours has when it was made.
   */
  tradesLate?: true
  /** It has none that are worth showing, so neither connector does. */
  noTape?: true
  /**
   * ccxt does not say when a book was. Both get the same changes in the same
   * steps, so nearly every book of ours has to be one of ccxt's.
   */
  noTimes?: true
  /**
   * ccxt hears the same market on another connection, which has other numbers
   * for the trades and brings the changes of a book in other parcels. So a book
   * of the one only has to be one that the other had as well, at whichever
   * moment, and not every one: with two changes in one parcel nobody has the
   * book between. `older` says nothing about how often. A `slower` one is a
   * picture ten times a second, where we hear of each change: there it is
   * ccxt's books that have to be among ours. With `parcels` each of the two is
   * a parcel ten or twenty times a second that begins at another moment, and
   * three quarters of the books of the one with fewer of them are the same. A
   * change that got lost would stay in the book of one of them, and from there
   * on none would be.
   */
  feed?: 'older' | 'slower' | 'parcels'
  /**
   * So many of a hundred books of one millisecond may differ, where a market
   * changes twice in one and the two feeds each have another of them. With a
   * change that got lost it would be nearly all of them.
   */
  twiceInOneMs?: number
  /**
   * ccxt gets no further than its first picture of the book, so ours has nothing
   * to stand next to here.
   */
  booksStandStill?: true
  /** What ccxt counts a candle in, where that is not the coin. */
  contractsPerCoin?: number
  /** How far down ccxt's book is whole. 20 unless it says something else. */
  levels?: number
}

// ccxt to where Binance answers everybody, as `TO_BINANCE` does for ours.

const binanceVenue: typeof binanceCcxtVenue = {
  ...binanceCcxtVenue,
  applyUrls: (exchange, country, ctx) => {
    binanceCcxtVenue.applyUrls?.(exchange, country, ctx)
    if (!FROM_US) return
    const api = exchange.urls['api'] as Record<string, unknown>
    api['public'] = 'https://data-api.binance.vision/api/v3'
    const ws = api['ws'] as Record<string, unknown>
    ws['spot'] = 'wss://data-stream.binance.vision/ws'
  },
}
const binanceFuturesVenue: typeof binanceFuturesCcxtVenue = {
  ...binanceFuturesCcxtVenue,
  applyUrls: (exchange, country, ctx) => {
    binanceFuturesCcxtVenue.applyUrls?.(exchange, country, ctx)
    if (FROM_US) exchange.urls['api'] = exchange.urls['test']
  },
}

const MOVED: Array<Moved> = [
  {
    name: 'okx',
    pair: 'ETH-USDT',
    ours: () =>
      createOkxMarketConnectorPlugin(okxMarketConnectorManifest, FRESH),
    ccxt: () => createOkxOnCcxt(okxOnCcxt),
  },
  {
    name: 'okx-futures',
    pair: 'ETH-USDT-USDT',
    ours: () =>
      createOkxFuturesMarketConnectorPlugin(
        okxFuturesMarketConnectorManifest,
        FRESH,
      ),
    ccxt: () => createOkxFuturesOnCcxt(okxFuturesOnCcxt),
  },
  {
    name: 'binance',
    pair: 'ETH-USDT',
    ours: () =>
      createBinanceMarketConnectorPlugin(
        binanceMarketConnectorManifest,
        TO_BINANCE,
      ),
    ccxt: () => createCcxtConnectorPlugin(binanceVenue, binanceOnCcxt),
  },
  {
    name: 'binance-futures',
    pair: 'ETH-USDT-USDT',
    ours: () =>
      createBinanceFuturesMarketConnectorPlugin(
        binanceFuturesMarketConnectorManifest,
        TO_BINANCE,
      ),
    ccxt: () =>
      createCcxtFuturesConnectorPlugin(
        binanceFuturesVenue,
        binanceFuturesOnCcxt,
      ),
  },
  {
    name: 'bybit',
    pair: 'ETH-USDT',
    ours: () =>
      createBybitMarketConnectorPlugin(bybitMarketConnectorManifest, FRESH),
    ccxt: () => createBybitOnCcxt(bybitOnCcxt),
  },
  {
    name: 'bybit-futures',
    pair: 'ETH-USDT-USDT',
    ours: () =>
      createBybitFuturesMarketConnectorPlugin(
        bybitFuturesMarketConnectorManifest,
        FRESH,
      ),
    ccxt: () => createBybitFuturesOnCcxt(bybitFuturesOnCcxt),
  },
  {
    name: 'kraken',
    pair: 'BTC-USD',
    ours: () =>
      createKrakenMarketConnectorPlugin(krakenMarketConnectorManifest, FRESH),
    ccxt: () => createKrakenOnCcxt(krakenOnCcxt),
  },
  {
    // Until 1 March 2027: that day Kraken ends the connection ccxt is on.
    name: 'kraken-futures',
    pair: 'BTC-USD-USD',
    ours: () =>
      createKrakenFuturesMarketConnectorPlugin(
        krakenFuturesMarketConnectorManifest,
        FRESH,
      ),
    ccxt: () => createKrakenFuturesOnCcxt(krakenFuturesOnCcxt),
    feed: 'older',
  },
  {
    name: 'kucoin',
    pair: 'BTC-USDT',
    ours: () =>
      createKucoinMarketConnectorPlugin(kucoinMarketConnectorManifest, FRESH),
    ccxt: () => createKucoinOnCcxt(kucoinOnCcxt),
    feed: 'slower',
  },
  {
    name: 'kucoin-futures',
    pair: 'BTC-USDT-USDT',
    ours: () =>
      createKucoinFuturesMarketConnectorPlugin(
        kucoinFuturesMarketConnectorManifest,
        FRESH,
      ),
    ccxt: () => createKucoinFuturesOnCcxt(kucoinFuturesOnCcxt),
    feed: 'slower',
    contractsPerCoin: 1_000,
    // Its feed of fifty levels often has no more than fifteen on a side.
    levels: 5,
  },
  {
    name: 'coinbase',
    pair: 'BTC-USD',
    ours: () =>
      createCoinbaseMarketConnectorPlugin(
        coinbaseMarketConnectorManifest,
        FRESH,
      ),
    ccxt: () => createCoinbaseOnCcxt(coinbaseOnCcxt),
    feed: 'parcels',
  },
  {
    name: 'gate',
    pair: 'BTC-USDT',
    ours: () =>
      createGateMarketConnectorPlugin(gateMarketConnectorManifest, FRESH),
    ccxt: () => createGateOnCcxt(gateOnCcxt),
    // ccxt's of fifty levels comes fifty times a second and ours of four
    // hundred ten times. By Gate's own numbers 6 of 84 were not the same book.
    twiceInOneMs: 20,
  },
  {
    name: 'mexc',
    pair: 'BTC-USDT',
    ours: () =>
      createMexcMarketConnectorPlugin(mexcMarketConnectorManifest, FRESH),
    ccxt: () => createMexcOnCcxt(mexcOnCcxt),
    noTape: true,
  },
  {
    name: 'bitget',
    pair: 'BTC-USDT',
    ours: () =>
      createBitgetMarketConnectorPlugin(bitgetMarketConnectorManifest, FRESH),
    ccxt: () => createBitgetOnCcxt(bitgetOnCcxt),
    // Ours is a parcel twenty times a second, and ccxt's a picture ten times.
    feed: 'parcels',
    levels: 5,
  },
  {
    name: 'htx',
    pair: 'BTC-USDT',
    ours: () =>
      createHtxMarketConnectorPlugin(htxMarketConnectorManifest, FRESH),
    ccxt: () => createHtxOnCcxt(htxOnCcxt),
    // ccxt listens to an older generation of its connections.
    feed: 'parcels',
    // The whole book HTX sends first is a second older than the first change
    // after it, and ccxt asks for another one each time. Ours was held next to
    // HTX's own pictures instead: 25 of 25 were the same on 30 December 2026.
    booksStandStill: true,
  },
  {
    name: 'cryptocom',
    // Not bitcoin: its book changes a hundred times a second, in parcels that
    // begin at another moment on each connection, and then a picture that ccxt
    // gets falls between two of ours.
    pair: 'LTC-USD',
    ours: () =>
      createCryptocomMarketConnectorPlugin(
        cryptocomMarketConnectorManifest,
        FRESH,
      ),
    ccxt: () => createCryptocomOnCcxt(cryptocomOnCcxt),
    feed: 'slower',
  },
  {
    name: 'bitfinex',
    pair: 'BTC-USD',
    ours: () =>
      createBitfinexMarketConnectorPlugin(
        bitfinexMarketConnectorManifest,
        FRESH,
      ),
    ccxt: () => createBitfinexOnCcxt(bitfinexOnCcxt),
    // ccxt gets each change by itself and without a time. Ours come together
    // when they happened together, so ccxt has books between ours.
    feed: 'older',
  },
  {
    name: 'upbit',
    pair: 'BTC-USDT',
    ours: () =>
      createUpbitMarketConnectorPlugin(upbitMarketConnectorManifest, FRESH),
    ccxt: () => createUpbitOnCcxt(upbitOnCcxt),
    // ccxt gets this many of a side there. We ask for all 30.
    levels: 15,
    tradesLate: true,
  },
  {
    name: 'bitvavo',
    pair: 'BTC-EUR',
    ours: () =>
      createBitvavoMarketConnectorPlugin(bitvavoMarketConnectorManifest, FRESH),
    ccxt: () => createBitvavoOnCcxt(bitvavoOnCcxt),
    noTimes: true,
  },
]

/** What a computer adds behind the ninth digit is not a difference. */
const digits = (value: number) => Number(value.toPrecision(9))

const candleText = ({ ts, open, high, low, close, volume }: Candle) =>
  [ts, ...[open, high, low, close, volume].map(digits)].join(' ')
const bookText = ({ bids, asks }: OrderbookUpdate, depth: number) =>
  JSON.stringify(
    [bids, asks].map((side) =>
      side
        .slice(0, depth)
        .map((level) => Object.values(level).map(Number).map(digits)),
    ),
  )

describe.skipIf(!LIVE)('the same as through ccxt', () => {
  for (const moved of MOVED) {
    const {
      name,
      pair,
      ours,
      ccxt,
      feed,
      contractsPerCoin,
      twiceInOneMs,
      noTape,
      booksStandStill,
      tradesLate,
      noTimes,
      levels = 20,
    } = moved
    if (!ASKED.has(name)) continue

    it(`${name}: candles, trades and order books are the same through both`, async () => {
      const plugins = [ours(), ccxt()]
      const about = (
        capability: CapabilityId,
        timeframe: '1m' | '1h' | '1d',
      ) => ({
        capability,
        params: { pair, timeframe, limit: 200 },
        context: {
          pair,
          market: name,
          timeframe,
          mode: 'live' as const,
          country: '',
        },
      })
      try {
        for (const timeframe of ['1m', '1h', '1d'] as const) {
          const [mine, theirs] = await Promise.all(
            plugins.map(
              (plugin) =>
                plugin.execute(
                  about('market-data:history', timeframe),
                ) as Promise<Array<Candle>>,
            ),
          )
          const known = new Set(
            theirs.map((bar) =>
              candleText({
                ...bar,
                volume: bar.volume / (contractsPerCoin ?? 1),
              }),
            ),
          )
          // The bar that still moves is another one a moment later, and the
          // one before it may have closed between the two questions.
          // ccxt asks for a stretch of time, and gets a few bars less.
          const closed = mine
            .slice(0, -2)
            .filter(({ ts }) => ts >= (theirs[0]?.ts ?? 0))
          expect(
            closed.length,
            `${name}: ${timeframe} candles`,
          ).toBeGreaterThan(150)
          expect(
            closed.map(candleText).filter((bar) => !known.has(bar)),
            `${name}: ${timeframe} candles that ccxt does not have`,
          ).toEqual([])
        }

        const heard = plugins.map((plugin) => {
          const books = new Map<number | string, string>()
          const trades = new Map<string, string>()
          const stops = [
            plugin.subscribe!(about('market-data:orderbook', '1m'), (said) => {
              const book = said as OrderbookUpdate
              const text = bookText(book, levels)
              books.set(feed || noTimes ? text : book.ts, text)
            }),
          ]
          if (!noTape) {
            stops.push(
              plugin.subscribe!(about('market-data:trades', '1m'), (said) => {
                for (const trade of (said as TradesUpdate).trades) {
                  const { id, ts, side, price, size } = trade
                  const text = [
                    ...(tradesLate ? [] : [ts]),
                    side,
                    digits(price),
                    digits(size),
                  ].join(' ')
                  trades.set(feed ? text : String(id), text)
                }
              }),
            )
          }
          return { books, trades, stops }
        })
        await Bun.sleep(LISTEN_MS)
        for (const { stops } of heard) for (const stop of stops) stop()

        const [mine, theirs] = heard
        const differ = (
          one: Map<unknown, string>,
          two: Map<unknown, string>,
        ) => {
          const shared = [...one.keys()].filter((key) => two.has(key))
          return {
            shared: shared.length,
            other: shared
              .filter((key) => one.get(key) !== two.get(key))
              .map((key) => `${one.get(key)} and ${two.get(key)}`),
          }
        }
        const books = differ(mine.books, theirs.books)
        const trades = differ(mine.trades, theirs.trades)
        console.log(
          `${name}: ${books.shared} books and ${trades.shared} trades through both, of ${mine.books.size} and ${theirs.books.size} books`,
        )
        expect(
          booksStandStill ? mine.books.size : books.shared,
          `${name}: books both had at the same millisecond`,
        ).toBeGreaterThan(ENOUGH_BOOKS)
        if (feed && !booksStandStill) {
          const all = {
            older: mine.books.size,
            slower: theirs.books.size,
            parcels: Math.min(mine.books.size, theirs.books.size),
          }
          expect(
            books.shared / all[feed],
            `${name}: how many of these books the other had`,
          ).toBeGreaterThan(feed === 'parcels' ? HALF : MOST)
        }
        if (noTimes) {
          expect(
            books.shared / mine.books.size,
            `${name}: how many of our books ccxt had`,
          ).toBeGreaterThan(MOST)
        }
        const mayDiffer = Math.floor((books.shared * (twiceInOneMs ?? 0)) / 100)
        expect(
          books.other.slice(mayDiffer),
          `${name}: books that differ`,
        ).toEqual([])
        expect(trades.other, `${name}: trades that differ`).toEqual([])
      } finally {
        await Promise.all(plugins.map((plugin) => plugin.destroy?.()))
      }
    }, 120_000)
  }
})
