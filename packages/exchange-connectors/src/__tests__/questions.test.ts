// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * An exchange where people bet on questions: too many to list, so each outcome
 * is looked up, and nothing that streams, so everything is asked for.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { createOutcomes } from '../core/outcomes'
import {
  FakeNet,
  market,
  pretend,
  pretendAccount,
  until,
  wait,
} from './pretend'
import type { Exchange, ExchangeOptions } from '../core/exchange'
import type { StreamState } from '../core/watch'
import type { ExchangeFile } from '../format'
import type { AccountOrder, Candle, Market, Outcome } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const outcome = (id: string, more: Partial<Outcome> = {}): Market =>
  market(id, {
    id,
    kind: 'outcome',
    price: { step: '0.01', below: '1' },
    size: { step: '1' },
    outcome: {
      label: 'Yes',
      question: `Will it be ${id}?`,
      event: null,
      endsAt: null,
      paid: null,
      ...more,
    },
  })
const rain = outcome('rain')

const asks = (to: string) => ({
  asks: [{ to, read: (answer: any) => answer }],
  read: ([answer]: [any]) => answer,
})

function start(
  more: Partial<ExchangeFile> = {},
  outcomeId?: ExchangeOptions['outcomeId'],
) {
  const net = new FakeNet()
    .answer('/named?rain', [rain, outcome('sun')])
    .answer('/named?', [])
    .answer('/archive?snow', [outcome('snow', { paid: 1 })])
    .answer('/archive?', [])
    .answer('/book', { bids: [[0.4, 1]], asks: [[0.6, 1]], whole: true })
    .answer('/ticker', { last: 0.5 })
    .answer('/trades', [{ id: 't', price: 0.5, size: 1, side: 'buy', ts: 1 }])
  const { watchBook, watchTicker, watchTrades, watchCandles, ...file } =
    pretend({
      kinds: ['outcome'],
      markets: undefined,
      sockets: {},
      outcomes: {
        named: [
          (ids) => asks(`/named?${ids.join()}`),
          (ids) => asks(`/archive?${ids.join()}`),
        ],
        events: (wanted) => asks(`/events?${JSON.stringify(wanted)}`),
      },
      asksEveryMs: { candles: 5, ticker: 5, trades: 5, book: 5 },
      ticker: () => ({ to: '/ticker', read: (answer: any) => answer }),
      trades: () => ({ to: '/trades', read: (answer: any) => answer }),
      account: pretendAccount({
        onlyLimits: true,
        watch: () => [],
        streamsOpenOrders: undefined,
        asksEveryMs: 5,
      }),
      ...more,
    })
  const exchange = createExchange(file, { network: net.network, outcomeId })
  open = exchange
  return {
    net,
    exchange,
    account: () => exchange.connect({ key: { word: 'x' } }),
  }
}
const path = (urls: Array<string>) =>
  urls.map((url) => url.replace('https://pretend.test', ''))

describe('an outcome', () => {
  it('is looked up once, with what comes along', async () => {
    const { net, exchange } = start()
    const both = await Promise.all([
      exchange.market({ outcome: 'rain' }),
      exchange.market({ outcome: 'rain' }),
    ])
    expect(both.map(({ id }) => id)).toEqual(['rain', 'rain'])
    expect((await exchange.market({ outcome: 'sun' })).id).toBe('sun')
    expect(path(net.asked)).toEqual(['/named?rain'])
  })

  it('is looked for in one place after the other', async () => {
    const { net, exchange } = start()
    const found = await exchange.market({ outcome: 'snow' })
    expect(found.outcome?.paid).toBe(1)
    expect(path(net.asked)).toEqual(['/named?snow', '/archive?snow'])
  })

  it('may go by a name that only the app knows', async () => {
    const asked: Array<string> = []
    const { net, exchange } = start({}, (name) => {
      asked.push(name)
      if (name === 'WET') return 'rain'
      return name === 'COLD' ? Promise.resolve('snow') : Promise.resolve(null)
    })
    expect((await exchange.market({ outcome: 'WET' })).id).toBe('rain')
    expect((await exchange.market({ outcome: 'COLD' })).id).toBe('snow')
    await expect(exchange.market({ outcome: 'ODD' })).rejects.toMatchObject({
      kind: 'unlisted',
      message: 'Pretend does not have ODD',
    })
    expect(path(net.asked)).toEqual([
      '/named?rain',
      '/named?snow',
      '/archive?snow',
    ])
    expect(asked).toEqual(['WET', 'COLD', 'ODD'])
  })

  it('is watched as soon as somebody can say what it is called', async () => {
    const answers = [
      () => Promise.reject(new Error('offline')),
      () => Promise.reject(new Error('offline')),
      () => Promise.resolve('rain'),
    ]
    const { exchange } = start({}, () => (answers.shift() ?? answers[0])())
    const states: Array<StreamState['is']> = []
    const stop = exchange.watchTicker(
      { outcome: 'WET' },
      () => {},
      ({ is }) => states.push(is),
    )
    await until(() => states.includes('waiting'))
    expect(states).toEqual(['starting', 'waiting'])
    stop()
  })

  it('that is nowhere is not asked for again at once', async () => {
    const { net, exchange } = start()
    for (const _ of [1, 2]) {
      expect(exchange.market({ outcome: 'hail' })).rejects.toMatchObject({
        kind: 'unlisted',
      })
      await wait(1)
    }
    expect(net.asked).toHaveLength(2)
  })

  it('is kept as we knew it when nobody answers', async () => {
    let isDown = false
    const found = outcome('fog', { endsAt: Date.now() - 1 })
    const outcomes = createOutcomes([
      async () => {
        if (isDown) throw new Error('down')
        return [found]
      },
    ])
    expect(outcomes.known('fog')).toBeNull()
    expect(await outcomes.find(['fog'])).toEqual([found])
    expect(outcomes.known('fog')).toEqual(found)
    isDown = true
    const { now } = Date
    // A minute after its end it may have been settled.
    Date.now = () => now() + 61_000
    try {
      expect(outcomes.known('fog')).toBeNull()
      expect(await outcomes.find(['fog'])).toEqual([found])
      expect(outcomes.find(['wind'])).rejects.toThrow('down')
    } finally {
      Date.now = now
    }
  })

  it('has no list with all of them', async () => {
    const { exchange } = start()
    expect(exchange.markets()).rejects.toThrow()
  })

  it('belongs to something that can be searched for', async () => {
    const { net, exchange } = start()
    net.answer('/events?', [])
    await exchange.events({ text: 'weather' })
    expect(decodeURI(net.asked[0])).toEndWith('/events?{"text":"weather"}')
  })

  it('is a question of its own kind of exchange', async () => {
    const exchange = createExchange(pretend(), {
      network: new FakeNet().network,
    })
    open = exchange
    expect(exchange.events({ busy: true })).rejects.toMatchObject({
      kind: 'refused',
    })
  })
})

describe('what is asked for again and again', () => {
  it('stops with the last one who watches', async () => {
    const { net, exchange } = start()
    const seen: Array<number> = []
    const stop = exchange.watchBook({ outcome: 'rain' }, ({ bids }) =>
      seen.push(bids[0][0]),
    )
    await until(() => seen.length > 2)
    stop()
    await wait(10)
    const { length } = net.asked
    await wait(20)
    expect(net.asked).toHaveLength(length)
  })

  it('tells each trade once', async () => {
    const { net, exchange } = start()
    const seen: Array<string> = []
    exchange.watchTrades({ outcome: 'rain' }, (all) =>
      seen.push(...all.map(({ id }) => id)),
    )
    await until(() => net.asked.length > 4)
    net.answer('/trades', [
      { id: 'u', price: 0.6, size: 1, side: 'sell', ts: 2 },
      { id: 't', price: 0.5, size: 1, side: 'buy', ts: 1 },
    ])
    await until(() => seen.length > 1)
    expect(seen).toEqual(['t', 'u'])
  })

  it('asks for all candles once, and then for the last ones', async () => {
    const { net, exchange } = start()
    const now = Math.floor(Date.now() / 60_000) * 60_000
    const bar = (ts: number, close: number): Candle => ({
      ts,
      open: 0.5,
      high: 0.9,
      low: 0.1,
      close,
      volume: 1,
    })
    const before = [bar(now - 60_000, 0.4), bar(now, 0.5)]
    net.answer('/candles', before)
    const told: Array<[boolean, Array<number>]> = []
    exchange.watchCandles({ outcome: 'rain' }, '1m', ({ whole, candles }) =>
      told.push([whole, candles.map(({ close }) => close)]),
    )
    await until(() => told.length > 0 && net.asked.length > 4)
    // Nothing is said while nothing is new.
    expect(told).toEqual([[true, [0.4, 0.5]]])
    // A minute from before that comes late is no news either.
    net.answer('/candles', [bar(now - 120_000, 0.3), before[0], bar(now, 0.6)])
    await until(() => told.length > 1)
    expect(told[1]).toEqual([false, [0.6]])
    const asked = path(net.asked).filter((url) => url.startsWith('/candles'))
    expect(asked[0]).toBe('/candles?rain&300')
    expect(asked.at(-1)).toMatch(/^\/candles\?rain&[23]$/)
  })

  it('says nothing of one miss, and waits longer after each', async () => {
    const { net, exchange } = start()
    const states: Array<StreamState> = []
    const seen: Array<number> = []
    exchange.watchTicker(
      { outcome: 'rain' },
      ({ last }) => seen.push(last),
      (state) => states.push(state),
    )
    await until(() => seen.length > 0)
    const down = () => new Response('', { status: 503 })
    net.answer('/ticker', down, { last: 0.6 })
    await until(() => seen.includes(0.6))
    expect(states.filter(({ is }) => is === 'waiting')).toEqual([])
    net.answer('/ticker', down)
    await until(() => states.filter(({ is }) => is === 'waiting').length > 1)
    const waits = states.flatMap((each) =>
      each.is === 'waiting' ? [each.retryInMs] : [],
    )
    expect(waits.slice(0, 2)).toEqual([10, 20])
  })

  it('waits no longer than it was told to by one that is busy', async () => {
    const { net, exchange } = start({
      refusal: (status) =>
        status === 429 ? { kind: 'busy', retryAfterMs: 1 } : null,
    })
    net.answer('/ticker', () => new Response('{}', { status: 429 }))
    const waits: Array<number> = []
    exchange.watchTicker(
      { outcome: 'rain' },
      () => {},
      (state) => state.is === 'waiting' && waits.push(state.retryInMs),
    )
    await until(() => waits.length > 2)
    expect(waits.slice(0, 3)).toEqual([5, 5, 5])
  })

  it('ends when the exchange says no', async () => {
    const { net, exchange } = start({
      refusal: (status) => (status === 404 ? { kind: 'unlisted' } : null),
    })
    net.answer('/ticker', () => new Response('{}', { status: 404 }))
    const states: Array<StreamState> = []
    exchange.watchTicker(
      { outcome: 'rain' },
      () => {},
      (state) => states.push(state),
    )
    await until(() => states.some(({ is }) => is === 'refused'))
    const { length } = net.asked
    await wait(20)
    expect(net.asked).toHaveLength(length)
  })

  it('asks once about an outcome that has paid', async () => {
    const { net, exchange } = start()
    let seen = 0
    exchange.watchBook({ outcome: 'snow' }, () => seen++)
    await until(() => seen > 0)
    await wait(20)
    expect(path(net.asked).filter((url) => url === '/book?snow')).toHaveLength(
      1,
    )
  })
})

describe('several questions at once', () => {
  const some = (evenSome?: true) =>
    start({
      outcomes: {
        named: [],
        events: () => ({
          asks: ['/one', '/two'].map((to) => ({ to, read: (a: any) => a })),
          evenSome,
          read: (answers: Array<unknown>) => answers as any,
        }),
      },
    })

  it('may do with the answers there are', async () => {
    const { net, exchange } = some(true)
    net
      .answer('/one', () => new Response('', { status: 500 }))
      .answer('/two', 2)
    expect(await exchange.events({ busy: true })).toEqual([null, 2] as any)
    net.answer('/two', () => new Response('', { status: 500 }))
    expect(exchange.events({ busy: true })).rejects.toMatchObject({
      kind: 'network',
    })
  })

  it('need all of them everywhere else', async () => {
    const { net, exchange } = some()
    net
      .answer('/one', () => new Response('', { status: 500 }))
      .answer('/two', 2)
    expect(exchange.events({ busy: true })).rejects.toMatchObject({
      kind: 'network',
    })
  })
})

describe('an order for an outcome', () => {
  const order = {
    id: '1',
    mode: 'live',
    market: { outcome: 'rain' },
    side: 'buy',
    type: 'limit',
    price: '0.4',
    size: { contracts: '3' },
  } as const

  it('is one market, found by its name', async () => {
    const { net, account } = start()
    net.answer('/place', { id: '77' })
    expect(await account().placeOrder(order)).toMatchObject({
      state: 'accepted',
      id: '77',
    })
    expect(JSON.parse(net.sent.at(-1)!.body)).toMatchObject({
      market: 'rain',
      size: '3',
      price: '0.4',
    })
  })

  it('knows no leverage and nothing to reduce', async () => {
    const { net, account } = start()
    for (const more of [{ leverage: 2 }, { reduceOnly: true }]) {
      const answer = await account().placeOrder({ ...order, ...more })
      expect(answer).toMatchObject({ state: 'refused' })
    }
    expect(net.asked.some((url) => url.includes('/place'))).toBe(false)
  })

  it('is told of though nobody had asked about its question', async () => {
    const { net, account } = start()
    const row = (id: string, marketId: string) => ({
      id,
      marketId,
      side: 'buy',
      type: 'limit',
      price: '0.4',
      size: '3',
      filled: '0',
      state: 'open',
      createdAt: 1,
      updatedAt: 1,
    })
    net.answer('/open', [])
    net.answer('/money', [])
    const heard: Array<AccountOrder> = []
    account().watchOrders((each) => heard.push(each))
    await until(() => net.asked.length > 1)
    net.answer('/open', [row('a', 'rain'), row('b', 'snow')])
    await until(() => heard.length > 1)
    expect(heard.map(({ market: of }) => of.id)).toEqual(['rain', 'snow'])
  })
})
