// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Hyperliquid's own messages, recorded on 29 December 2026. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { hyperliquid } from '../exchanges/hyperliquid'
import bookFrames from './frames/hyperliquid-book.json'
import marketFrames from './frames/hyperliquid-markets.json'
import otherFrames from './frames/hyperliquid-other.json'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, CandleNews, Ticker, Trade } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const [meta] = marketFrames as [object, object]
const BTC = { base: 'BTC', quote: 'USDC', settle: 'USDC' }

/** Only `meta` and `metaAndAssetCtxs` are told apart, by who is asking. */
function start(answer: unknown = meta, options = {}) {
  const net = new FakeNet().answer('/info', answer)
  const bodies: Array<any> = []
  const exchange = createExchange(hyperliquid, {
    network: {
      ...net.network,
      fetch: (url, init) => {
        bodies.push(JSON.parse(String(init.body)))
        return net.network.fetch(url, init)
      },
    },
    ...options,
  })
  open = exchange
  const connected = (count: number) =>
    until(() => net.sockets.length > 0 && net.socket.sent.length >= count)
  return { net, exchange, bodies, connected }
}

const only = (channel: string) =>
  otherFrames.filter((frame) => frame.channel === channel)

describe('Hyperliquid', () => {
  it('lists its markets with what an order needs to know', async () => {
    const { exchange } = start()
    const all = await exchange.markets()
    expect(all[0]).toEqual({
      id: 'BTC',
      kind: 'perp',
      base: 'BTC',
      quote: 'USDC',
      settle: 'USDC',
      open: true,
      price: { figures: 5, decimals: 1 },
      size: { step: '0.00001', minWorth: '10' },
      contractSize: 1,
      maxLeverage: 40,
      own: { asset: 0, onlyIsolated: false },
    })
    expect(all.map(({ id, open: isOpen }) => [id, isOpen])).toEqual([
      ['BTC', true],
      ['ETH', true],
      ['MATIC', false],
      ['kPEPE', true],
    ])
    expect(all[3].size.step).toBe('1')
  })

  it('has every price at once, and what is paid next', async () => {
    const { exchange, net } = start()
    await exchange.markets()
    net.answer('/info', marketFrames)
    const all = await exchange.tickers()
    expect([...all.keys()]).toEqual(['BTC', 'ETH', 'kPEPE'])
    const btc = all.get('BTC')!
    expect(btc).toMatchObject({
      last: 48095.5,
      mark: 48091,
      index: 48098,
      funding: 0.0000125,
      // It says neither, and a zero would be a lie.
      high24h: null,
      bid: null,
    })
    expect(btc.change24h).toBeCloseTo(-1.036, 3)
    expect(btc.worth24h! / btc.volume24h!).toBeCloseTo(48620, -1)

    const [first] = await exchange.fundings()
    expect(first).toMatchObject({ id: 'BTC', rate: 0.0000125, everyHours: 1 })
    expect(first.nextAt! % 3_600_000).toBe(0)
  })

  it('keeps the very book that Hyperliquid has', async () => {
    const { net, exchange, connected } = start()
    const books = new Map<number, Book>()
    exchange.watchBook({ base: 'KPEPE', quote: 'USDC' }, (book) =>
      books.set(book.ts, book),
    )
    await connected(1)
    expect(net.socket.sent).toEqual([
      '{"method":"subscribe","subscription":{"type":"l2","c":"kPEPE"}}',
    ])
    let compared = 0
    // Whole books of another channel were recorded next to the changes.
    net.socket.says(...bookFrames.filter(({ channel }) => channel === 'l2'))
    for (const frame of bookFrames) {
      const truth = frame.data as {
        time?: number
        levels?: Array<Array<{ px: string; sz: string }>>
      }
      const ours = books.get(truth.time ?? 0)
      if (!truth.levels || !ours) continue
      compared++
      const [bids, asks] = truth.levels.map((side) =>
        side.map(({ px, sz }) => [Number(px), Number(sz)]),
      )
      expect(ours.bids).toEqual(bids as Book['bids'])
      expect(ours.asks).toEqual(asks as Book['asks'])
    }
    expect(compared).toBe(2)
    expect(books.size).toBe(48)
  })

  it('reads its trades, prices and candles', async () => {
    const { net, exchange, connected } = start()
    await exchange.markets()
    net.answer('/info', [])
    const trades: Array<Trade> = []
    const tickers: Array<Ticker> = []
    const candles: Array<CandleNews> = []
    exchange.watchTrades(BTC, (news) => trades.push(...news))
    exchange.watchTicker(BTC, (news) => tickers.push(news))
    exchange.watchCandles(BTC, '1m', (news) => candles.push(news))
    await connected(3)
    net.socket.says(...otherFrames)

    const said = only('trades').flatMap(({ data }) => data as Array<any>)
    // It begins with the last few trades, and one of them came again.
    const unique = new Set(said.map(({ tid }) => tid))
    expect(unique.size).toBe(said.length - 1)
    expect(trades).toHaveLength(unique.size)
    const sold = said.find(({ side }) => side === 'A')
    expect(trades.find(({ id }) => id.endsWith(`-${sold.tid}`))).toEqual({
      id: `${sold.time}-${sold.tid}`,
      price: Number(sold.px),
      size: Number(sold.sz),
      // A for ask: somebody sold into the bids.
      side: 'sell',
      ts: sold.time,
    })

    const contexts = only('activeAssetCtx').map(({ data }) => data as any)
    expect(tickers.map(({ last }) => last)).toEqual(
      contexts.map(({ ctx }) => Number(ctx.midPx)),
    )

    await until(() => candles.length > 0)
    const last = only('candle').at(-1)!.data as any
    expect(candles.at(-1)!.candles.at(-1)).toEqual({
      ts: last.t,
      open: Number(last.o),
      high: Number(last.h),
      low: Number(last.l),
      close: Number(last.c),
      volume: Number(last.v),
    })
  })

  it('asks for candles that opened before a moment, and not for that one', async () => {
    const { exchange, net, bodies } = start()
    await exchange.markets()
    net.answer('/info', [])
    const before = 1_798_560_000_000
    await exchange.candles(BTC, '1h', { limit: 3, before })
    expect(bodies.at(-1).req).toEqual({
      coin: 'BTC',
      interval: '1h',
      startTime: before - 1 - 3 * 3_600_000,
      endTime: before - 1,
    })
  })

  it('has no answer for a coin it does not have', async () => {
    const { exchange, net } = start()
    const [btc] = await exchange.markets()
    net.answer('/info', () => null)
    expect(exchange.book({ ...btc, id: 'NOPE' })).rejects.toMatchObject({
      kind: 'unlisted',
    })
  })

  it('has a test network of its own', async () => {
    const { exchange, net, connected } = start(meta, { paper: true })
    exchange.watchTicker(BTC, () => {})
    await connected(1)
    expect(net.asked).toEqual(['https://api.hyperliquid-testnet.xyz/info'])
    expect(net.socket.url).toBe('wss://api.hyperliquid-testnet.xyz/ws')
  })
})
