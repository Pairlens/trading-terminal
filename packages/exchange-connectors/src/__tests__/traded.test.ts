// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Candles of an exchange that streams none, made of its trades. */
import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test'
import { createExchange } from '../core/exchange'
import { SETTLE_MS, after } from '../core/traded'
import { FakeNet, market, pretend } from './pretend'
import type { Exchange } from '../core/exchange'
import type { ExchangeFile } from '../format'
import type { Candle, CandleNews, Trade } from '../types'

const MINUTE = 60_000
const noon = Date.UTC(2026, 11, 30, 12)

let open: Exchange | null = null
beforeEach(() => {
  jest.useFakeTimers()
  jest.setSystemTime(noon + 30_000)
})
afterEach(() => {
  open?.close()
  jest.useRealTimers()
})

/** Lets everything that waits for nothing but its turn have it. */
const settle = async () => {
  for (let turn = 0; turn < 60; turn++) await Promise.resolve()
}
/** Time goes by, and what waited for it happens. */
const pass = async (ms: number) => {
  await settle()
  jest.advanceTimersByTime(ms)
  await settle()
}

const bar = (minute: number, more: Partial<Candle> = {}): Candle => ({
  ts: noon + minute * MINUTE,
  open: 10,
  high: 11,
  low: 9,
  close: 10,
  volume: 1,
  ...more,
})
let count = 0
const trade = (minute: number, price: number, size = 1): Trade => ({
  id: `t${++count}`,
  ts: noon + minute * MINUTE,
  price,
  size,
  side: 'buy',
})

function start(more: Partial<ExchangeFile> = {}) {
  const net = new FakeNet()
  open = createExchange(pretend({ watchCandles: undefined, ...more }), {
    network: net.network,
  })
  const exchange = open
  return {
    net,
    exchange,
    watch: (timeframe: '1m' | '5m' = '1m', of = market('A')) => {
      const heard: Array<CandleNews> = []
      const states: Array<string> = []
      const stop = exchange.watchCandles(
        of,
        timeframe,
        (news) => heard.push(news),
        ({ is }) => states.push(is),
      )
      return { heard, states, stop }
    },
    trades: (...trades: Array<Trade>) =>
      net.socket.says({ on: 'trades:AUSD', trades }),
  }
}

describe('candles made of trades', () => {
  it('begin with history and grow with each trade', async () => {
    const { net, watch, trades } = start()
    net.answer('/candles', [bar(-1), bar(0, { volume: 0.1 })])
    const { heard, states } = watch()
    await pass(100)
    expect(heard).toEqual([
      { whole: true, candles: [bar(-1), bar(0, { volume: 0.1 })] },
    ])
    expect(states.at(-1)).toBe('live')
    trades(trade(0.6, 12, 0.2), trade(0.7, 8, 0.1))
    expect(heard[1]).toEqual({
      whole: false,
      candles: [bar(0, { high: 12, low: 8, close: 8, volume: 0.4 })],
    })
  })

  it('open a new one with the first trade of its time', async () => {
    const { net, watch, trades } = start()
    net.answer('/candles', [bar(-1), bar(0)])
    const { heard } = watch()
    await pass(100)
    trades(trade(0.9, 10.5), trade(1.1, 13, 2), trade(1.2, 12, 1))
    expect(heard[1].candles).toEqual([
      bar(0, { close: 10.5, volume: 2 }),
      bar(1, { open: 13, high: 13, low: 12, close: 12, volume: 3 }),
    ])
  })

  it('count no trade twice that history already had', async () => {
    const { net, watch, trades } = start()
    let answer: (candles: Array<Candle>) => void = () => {}
    net.answer('/candles', () => new Promise((resolve) => (answer = resolve)))
    const { heard } = watch()
    await pass(100)
    // The answer closes at 11, so it knows the first two and not the third.
    trades(trade(0.5, 10.5), trade(0.52, 11), trade(0.54, 10.8, 5))
    expect(heard).toEqual([])
    answer([bar(-1), bar(0, { close: 11, volume: 7 })])
    await settle()
    expect(heard[0].candles.at(-1)).toEqual(bar(0, { close: 10.8, volume: 12 }))
  })

  it('leave a trade alone that comes too late', async () => {
    const { net, watch, trades } = start()
    net.answer('/candles', [bar(-1), bar(0)])
    const { heard } = watch()
    await pass(100)
    trades(trade(-0.5, 99))
    expect(heard).toHaveLength(1)
  })

  it('let history have the last word on one that is over', async () => {
    const { net, watch, trades } = start()
    const official = bar(0, { high: 14, close: 10.5, volume: 9 })
    net.answer('/candles', [bar(-1), bar(0)], [bar(-1), official, bar(1)])
    const { heard } = watch()
    await pass(100)
    trades(trade(0.9, 10.5))
    trades(trade(1.1, 13, 2))
    expect(heard).toHaveLength(3)
    await pass(SETTLE_MS)
    // The one that goes on stays ours: it knows the newest trade.
    const going = bar(1, { open: 13, high: 13, low: 13, close: 13, volume: 2 })
    expect(heard[3]).toEqual({ whole: false, candles: [official, going] })
    // And it says nothing when it was right all along.
    await pass(MINUTE)
    expect(heard).toHaveLength(4)
  })

  it('ask for the past once each time one is over, and only then', async () => {
    const { net, watch, trades } = start()
    net.answer('/candles', [bar(-1), bar(0)])
    watch()
    await pass(100)
    for (let i = 0; i < 20; i++) trades(trade(0.8, 10))
    await pass(SETTLE_MS)
    expect(net.asked).toHaveLength(1)
    trades(trade(1.01, 10), trade(1.02, 10))
    trades(trade(1.03, 10))
    await pass(SETTLE_MS)
    expect(net.asked).toHaveLength(2)
  })

  it('fill what a lost connection left out', async () => {
    const { net, watch, trades } = start()
    const missed = bar(0, { high: 20, volume: 50 })
    net.answer(
      '/candles',
      [bar(-1), bar(0)],
      [missed, bar(1), bar(2, { volume: 3 })],
    )
    const { heard } = watch()
    await pass(100)
    trades(trade(0.6, 10))
    net.socket.drops()
    for (let i = 0; i < 10 && net.sockets.length < 2; i++) await pass(5_000)
    await pass(100)
    expect(net.sockets).toHaveLength(2)
    expect(heard.at(-1)).toEqual({
      whole: false,
      candles: [missed, bar(1), bar(2, { volume: 3 })],
    })
    trades(trade(2.5, 10, 2))
    expect(heard.at(-1)?.candles).toEqual([bar(2, { volume: 5 })])
  })

  it('show what trades while history will not come', async () => {
    const { net, watch, trades } = start()
    const { heard } = watch()
    await pass(100)
    trades(trade(0.6, 12, 2))
    await pass(5_000)
    expect(heard[0].whole).toBe(false)
    expect(heard[0].candles[0]).toMatchObject({ close: 12, volume: 2 })
    net.answer('/candles', [bar(-1), bar(0, { close: 12, volume: 6 })])
    await pass(120_000)
    expect(heard.at(-1)).toEqual({
      whole: true,
      candles: [bar(-1), bar(0, { close: 12, volume: 6 })],
    })
  })

  it('end when the exchange has none', async () => {
    const { net, watch, trades } = start()
    net.answer('/candles', new Response('{}', { status: 400 }))
    const { heard, states } = watch()
    await pass(100)
    expect(states.at(-1)).toBe('refused')
    trades(trade(0.6, 12))
    expect(heard).toEqual([])
  })

  it('make longer ones too, of a length it has', async () => {
    const { net, watch, trades } = start({ folds: { '5m': '1m' } })
    net.answer('/candles', [bar(-1), bar(0, { volume: 2 }), bar(1)])
    const { heard } = watch('5m')
    await pass(100)
    expect(heard[0].candles.map(({ volume }) => volume)).toEqual([3])
    trades(trade(2.1, 15, 4))
    expect(heard[1].candles).toEqual([
      bar(0, { high: 15, close: 15, volume: 7 }),
    ])
  })

  it('count coins, not contracts', async () => {
    const { net, watch, trades } = start()
    net.answer('/candles', [bar(0, { volume: 100 })])
    const { heard } = watch('1m', market('A', { contractSize: 0.01 }))
    await pass(100)
    trades(trade(0.6, 10, 50))
    expect(heard.map(({ candles }) => candles[0].volume)).toEqual([1, 1.5])
  })

  it('stop asking once nobody looks', async () => {
    const { net, watch, trades } = start()
    net.answer('/candles', [bar(-1), bar(0)])
    const { stop, heard } = watch()
    await pass(100)
    trades(trade(1.1, 13))
    stop()
    await pass(SETTLE_MS * 40)
    expect(net.asked).toHaveLength(1)
    expect(heard).toHaveLength(2)
  })
})

describe('candles made of prices', () => {
  const at = (minute: number, price: number) => ({
    ts: noon + minute * MINUTE,
    price,
  })
  const flat = (minute: number, price: number): Candle => ({
    ts: noon + minute * MINUTE,
    open: price,
    high: price,
    low: price,
    close: price,
    volume: 0,
  })
  const ours = (
    minute: number,
    [open, high, low, close]: [number, number, number, number],
  ): Candle => ({
    ts: noon + minute * MINUTE,
    open,
    high,
    low,
    close,
    volume: 0,
  })

  /** History is three minutes behind, and ends in the price of right now. */
  const quoted = () => {
    const made = start({
      watchPrices: ({ id }) => ({
        topics: [{ name: `trades:${id}`, ask: `trades:${id}` }],
      }),
    })
    made.net.answer('/candles', [ours(-3, [9, 10, 9, 10]), flat(0, 11)])
    return {
      ...made,
      prices: (...prices: Array<{ ts: number; price: number }>) =>
        made.net.socket.says({ on: 'trades:AUSD', prices }),
    }
  }

  it('grow with each price, and say nothing when it stays', async () => {
    const { watch, prices, trades } = quoted()
    const { heard } = watch()
    await pass(100)
    prices(at(0.6, 12), at(0.7, 10))
    prices(at(0.8, 10))
    // What trades is not what the past is made of.
    trades(trade(0.9, 50))
    expect(heard.slice(1)).toEqual([
      { whole: false, candles: [ours(0, [11, 12, 10, 10])] },
    ])
  })

  it('open where the one before closed, over a quiet time too', async () => {
    const { watch, prices } = quoted()
    const { heard } = watch()
    await pass(100)
    prices(at(2.5, 13))
    expect(heard[1].candles).toEqual([flat(1, 11), ours(2, [11, 13, 11, 13])])
  })

  it('get what history knew later, and keep how far they went', async () => {
    const { net, watch, prices } = quoted()
    const { heard } = watch()
    await pass(100)
    prices(at(0.6, 14))
    net.answer('/candles', [
      ours(-3, [9, 10, 9, 10]),
      ours(-2, [10, 12, 10, 12]),
      ours(-1, [12, 12, 8, 8]),
      ours(0, [8, 12, 8, 12]),
      flat(1, 99),
    ])
    prices(at(1.1, 12))
    await pass(SETTLE_MS)
    expect(heard.at(-1)?.candles).toEqual([
      ours(-2, [10, 12, 10, 12]),
      ours(-1, [12, 12, 8, 8]),
      ours(0, [8, 14, 8, 12]),
      ours(1, [14, 14, 12, 12]),
    ])
  })

  it('stay where history does not know them yet after a cut', async () => {
    const { net, watch, prices } = quoted()
    const { heard } = watch()
    await pass(100)
    prices(at(0.6, 12), at(1.1, 13))
    await pass(50_000)
    net.answer('/candles', [ours(-3, [9, 10, 9, 10]), flat(2, 15)])
    net.socket.drops()
    await pass(5_000)
    prices(at(2.1, 15))
    await pass(5_000)
    expect(net.sockets).toHaveLength(2)
    expect(heard.length).toBeGreaterThan(2)
    // Whoever comes later is told all of them.
    expect(watch().heard[0].candles).toEqual([
      ours(-3, [9, 10, 9, 10]),
      ours(0, [11, 12, 11, 12]),
      ours(1, [12, 13, 12, 13]),
      flat(2, 15),
    ])
  })
})

describe('what a candle does not know yet', () => {
  const said = (close: number, ...trades: Array<Trade>) =>
    after(bar(0, { close }), trades, '1m').map(({ price }) => price)

  it('is what came after the trade it closes with', () => {
    expect(
      said(11, trade(0.1, 10), trade(0.2, 11), trade(0.3, 12), trade(1, 11)),
    ).toEqual([12, 11])
  })
  it('is everything when it closes with none of them', () => {
    expect(said(5, trade(0.1, 10), trade(0.2, 11))).toEqual([10, 11])
  })
})

describe('a past that comes in stretches of time', () => {
  it('goes on over a quiet night, and ends after some of them', async () => {
    const { net, exchange } = start({ pagesAreTime: true, candlesPerAsk: 2 })
    const page = (before: number) => `before=${noon + before * MINUTE}`
    net
      .answer(page(0), [bar(-1)])
      .answer(page(-1), [])
      .answer(page(-3), [])
      .answer(page(-5), [bar(-6)])
      .answer('before', [])
    const candles = exchange.candles(market('A'), '1m', {
      limit: 4,
      before: noon,
    })
    await settle()
    for (let i = 0; i < 20; i++) await pass(1_000)
    expect((await candles).map(({ ts }) => (ts - noon) / MINUTE)).toEqual([
      -6, -1,
    ])
    expect(net.asked).toHaveLength(13)
  })
})

describe('a list of markets that no web page may read', () => {
  it('is another one there', async () => {
    const asked = []
    for (const isWebPage of [false, true]) {
      const net = new FakeNet().answer('/', [market('A')])
      const exchange = createExchange(
        pretend({
          markets: (_, inPage) => [
            { to: inPage ? '/open' : '/list', read: (answer) => answer },
          ],
        }),
        { network: { ...net.network, isWebPage } },
      )
      const list = exchange.markets()
      await pass(100)
      await list
      asked.push(new URL(net.asked[0]).pathname)
      exchange.close()
    }
    expect(asked).toEqual(['/list', '/open'])
  })
})
