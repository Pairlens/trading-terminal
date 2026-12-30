// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Messages of Polymarket, recorded on 30 December 2026. */
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test'
import { createExchange } from '../core/exchange'
import { candlesOf, polymarket } from '../exchanges/polymarket'
import { refusal } from '../exchanges/polymarket-shared'
import book from './frames/polymarket-book.json'
import reads from './frames/polymarket-reads.json'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Book, Ticker, Trade } from '../types'
import type { FakeSocket } from './pretend'

let open: Exchange | null = null
afterEach(() => {
  open?.close()
  setSystemTime()
})

const [RAW_UP] = reads.up
const [UP_ID, DOWN_ID] = RAW_UP.positionIds
/** Whether bitcoin ends the hour higher. The newer kind of question. */
const UP = { outcome: UP_ID }
const DOWN = { outcome: DOWN_ID }
const [RAW_NOMINEE] = reads.nominee
const [YES_ID, NO_ID] = JSON.parse(RAW_NOMINEE.clobTokenIds) as Array<string>
/** Who the Republicans put up in 2028. The older kind, one of many. */
const YES = { outcome: YES_ID }

const RECORDED = reads.candles1m[0].at

function start(at = RECORDED) {
  setSystemTime(at)
  const net = new FakeNet()
    .answer(`/markets?clob_token_ids=${UP_ID}`, reads.up)
    .answer(`/markets?clob_token_ids=${DOWN_ID}`, reads.up)
    .answer(`/markets?clob_token_ids=${YES_ID}`, reads.nominee)
    .answer(`/book?token_id=${UP_ID}`, reads.book)
    .answer(`/book?token_id=${DOWN_ID}`, reads.book)
    .answer('/v2/trades?condition=', reads.trades)
    .answer('series_slug=', reads.series)
    .answer('/public-search?', reads.search)
    .answer(`/events/${reads.event.id}`, reads.event)
  const exchange = createExchange(polymarket, { network: net.network })
  open = exchange
  return { net, exchange }
}

const asked = (net: FakeNet) => net.asked.map((url) => new URL(url))
const frames = (socket: FakeSocket) =>
  socket.sent
    .filter((frame) => frame !== 'PING')
    .map((frame) => JSON.parse(String(frame)))

describe('what there is at Polymarket', () => {
  it('has a market for each answer to a question', async () => {
    const { net, exchange } = start()
    const up = await exchange.market(UP)
    expect(up).toEqual({
      id: UP_ID,
      kind: 'outcome',
      base: 'btc-updown-1h-1798624800/btc-updown-1h-1798624800/Up',
      quote: 'USDC',
      open: true,
      price: { step: '0.01', below: '1' },
      size: { step: '0.01', min: '5' },
      contractSize: 1,
      outcome: {
        label: 'Up',
        question: 'Bitcoin Up or Down - December 30, 5:00AM-6:00AM ET',
        event: reads.series[0].id,
        endsAt: Date.parse('2026-12-30T11:00:00Z'),
        paid: null,
      },
      own: expect.objectContaining({
        index: 0,
        question: RAW_UP.conditionId,
        other: DOWN_ID,
        isNewer: true,
        oneWinner: false,
      }),
    })
    // One answer has both of them in it.
    expect(await exchange.market(DOWN)).toMatchObject({
      outcome: { label: 'Down' },
      own: { index: 1, other: UP_ID },
    })
    expect(net.asked).toHaveLength(1)
  })

  it('knows the older questions, and those with one winner', async () => {
    const { exchange } = start()
    expect(await exchange.market(YES)).toMatchObject({
      base: 'republican-presidential-nominee-2028/will-donald-trump-win-the-2028-republican-presidential-nomination/Yes',
      price: { step: '0.001' },
      own: { other: NO_ID, isNewer: false, oneWinner: true },
    })
  })

  it('does not ask for a name that cannot be one of its own', async () => {
    const { net, exchange } = start()
    await expect(exchange.market({ outcome: 'BTC-UP' })).rejects.toMatchObject({
      kind: 'unlisted',
    })
    expect(net.asked).toEqual([])
  })

  it('brings the questions of a series, the next one first', async () => {
    const { net, exchange } = start()
    const [now, next] = await exchange.events(
      { series: 'btc-up-or-down-hourly' },
      2,
    )
    expect(now).toMatchObject({ id: '1635622', oneWinner: false })
    expect(now.markets[0]).toMatchObject({
      id: RAW_UP.conditionId,
      source: 'https://data.chain.link/streams/btc-usd-twap-60s-streams',
      strike: 48620.76876289235,
      startsAt: null,
      measuresFrom: Date.parse('2026-12-30T10:00:00Z'),
      state: 'open',
      outcomes: [
        { id: UP_ID, label: 'Up', price: 0.235, bid: 0.23, ask: 0.24 },
        { id: DOWN_ID, label: 'Down', price: 0.765, bid: 0.76, ask: 0.77 },
      ],
    })
    expect(next.markets[0].measuresFrom).toBeGreaterThan(
      now.markets[0].measuresFrom ?? 0,
    )
    const [{ searchParams }] = asked(net)
    expect(Object.fromEntries(searchParams)).toMatchObject({
      series_slug: 'btc-up-or-down-hourly',
      order: 'endDate',
      ascending: 'true',
      active: 'true',
      closed: 'false',
    })
  })

  it('tells when a game begins, in the way it writes that', async () => {
    const { net, exchange } = start()
    const [raw] = reads.event.markets
    net.answer('/events/7', {
      ...reads.event,
      id: '7',
      markets: [{ ...raw, gameStartTime: '2026-12-30 19:30:00+00' }],
    })
    const [{ markets }] = await exchange.events({ id: '7' }, 1)
    expect(markets[0]).toMatchObject({
      startsAt: Date.parse('2026-12-30T19:30:00Z'),
      measuresFrom: null,
    })
  })

  it('knows no end of a game that is being played', async () => {
    const { net, exchange } = start()
    const kickOff = '2026-12-30T10:00:00Z'
    const [raw] = reads.event.markets
    net.answer('/events/7', {
      ...reads.event,
      endDate: kickOff,
      markets: [{ ...raw, endDate: kickOff, gameStartTime: kickOff }],
    })
    setSystemTime(Date.parse(kickOff) - 1)
    const [before] = await exchange.events({ id: '7' }, 1)
    expect(before.endsAt).toBe(Date.parse(kickOff))
    setSystemTime(Date.parse(kickOff) + 60_000)
    const [during] = await exchange.events({ id: '7' }, 1)
    expect(during.endsAt).toBeNull()
    expect(during.markets[0]).toMatchObject({ state: 'open', endsAt: null })
  })

  it('lists no game that has been played, and nothing that has paid', async () => {
    const { net, exchange } = start()
    const played = { ...reads.event, id: '8', ended: true }
    const paid = {
      ...reads.event,
      id: '9',
      markets: reads.event.markets.map((raw) => ({ ...raw, closed: true })),
    }
    net.answer('/events?', [played, paid, reads.event])
    const busiest = await exchange.events({ busy: true }, 3)
    expect(busiest.map(({ id }) => id)).toEqual([reads.event.id])
    expect(asked(net)[0].searchParams.get('order')).toBe('volume24hr')
  })

  it('searches, and finds one question by its number', async () => {
    const { net, exchange } = start()
    const [found] = await exchange.events({ text: 'republican nominee' }, 1)
    expect(found.title).toBe('Republican Presidential Nominee 2028')
    const [same] = await exchange.events({ id: '31875' }, 1)
    expect(same).toMatchObject({ id: '31875', oneWinner: true })
    expect(same.markets.map(({ shortName }) => shortName)).toEqual(
      reads.event.markets.map((raw) => raw.groupItemTitle),
    )
    expect(asked(net)[0].searchParams.get('q')).toBe('republican nominee')
  })
})

describe('prices at Polymarket', () => {
  it('has the best prices of both answers', async () => {
    const { exchange } = start()
    expect(await exchange.ticker(UP)).toMatchObject({
      last: 0.235,
      bid: 0.23,
      ask: 0.24,
      worth24h: RAW_UP.volume24hr,
    })
    const down = await exchange.ticker(DOWN)
    expect(down).toMatchObject({ last: 0.765, bid: 0.76, ask: 0.77 })
    // It fell by 0.265 since yesterday, and the other one rose by that.
    expect(down.change24h).toBeCloseTo((0.265 / 0.5) * 100, 6)
  })

  it('has the book, the best of each side first', async () => {
    const { exchange } = start()
    const { bids, asks } = await exchange.book(UP)
    expect([bids[0], asks[0]]).toEqual([
      [0.66, 951],
      [0.67, 208],
    ])
    expect(bids[1][0]).toBeLessThan(0.66)
  })

  it('has an empty book once a question is over', async () => {
    const { net, exchange } = start()
    net.answer(
      `/book?token_id=${UP_ID}`,
      new Response(
        '{"error":"No orderbook exists for the requested token id"}',
        { status: 404 },
      ),
    )
    expect(await exchange.book(UP)).toMatchObject({ bids: [], asks: [] })
  })

  it('counts who bought the other answer as a sale of this one', async () => {
    const { exchange } = start()
    const trades = await exchange.trades(UP)
    const raw = reads.trades.data
    expect(trades).toHaveLength(raw.length)
    const [first] = [...trades].sort((a, b) => b.ts - a.ts)
    expect(raw[0]).toMatchObject({ outcome: 'Down', side: 'BUY', price: 0.8 })
    expect(first).toMatchObject({ side: 'sell', price: 0.2 })
  })
})

describe('candles at Polymarket', () => {
  const at = (ts: number, price: number) => ({ ts, price })

  it('opens each one where the last one ended', () => {
    expect(
      candlesOf(
        [at(0, 0.5), at(30, 0.7), at(60, 0.6), at(90, 0.4)],
        0,
        120,
        60,
      ),
    ).toEqual([
      { ts: 0, open: 0.5, high: 0.7, low: 0.5, close: 0.6, volume: 0 },
      { ts: 60, open: 0.6, high: 0.6, low: 0.4, close: 0.4, volume: 0 },
    ])
  })

  it('says a quiet minute, and nothing before the first price', () => {
    expect(candlesOf([at(130, 0.5)], 0, 240, 60)).toEqual([
      { ts: 120, open: 0.5, high: 0.5, low: 0.5, close: 0.5, volume: 0 },
      { ts: 180, open: 0.5, high: 0.5, low: 0.5, close: 0.5, volume: 0 },
    ])
  })

  it('ends with what it costs right now', async () => {
    const { net, exchange } = start()
    const [window, before] = reads.candles1m
    net
      .answer('as_of=', before.answer)
      .answer('bucket_seconds=60', window.answer, before.answer)
    const bars = await exchange.candles(UP, '1m', { limit: 8 })
    const forming = bars.at(-1)
    expect(forming).toMatchObject({
      ts: RECORDED - (RECORDED % 60_000),
      close: 0.655,
    })
    // Its history is some minutes behind. What it does not know is not told.
    const known = bars.slice(0, -1)
    expect(known.length).toBeGreaterThan(3)
    for (const [i, bar] of known.entries()) {
      if (i > 0) expect(bar.open).toBe(known[i - 1].close)
    }
    expect(known.at(-1)?.ts).toBeLessThan(1_798_627_260_000)
  })

  it('makes longer ones out of short ones', async () => {
    const { net, exchange } = start(reads.candles5m[0].at)
    net.answer('/prices-history?', reads.candles5m[0].answer)
    const bars = await exchange.candles(YES, '5m', { limit: 12 })
    expect(new Set(bars.map(({ ts }) => ts % 300_000))).toEqual(new Set([0]))
    expect(bars.at(-1)?.close).toBe(0.0065)
  })
})

describe('what Polymarket tells by itself', () => {
  /** Plays what was recorded to whoever asked for it. */
  const play = (socket: FakeSocket, some = book.frames) => {
    for (const frame of some) {
      socket.says(typeof frame === 'string' ? frame : JSON.stringify(frame))
    }
  }

  it('asks for a first answer one way and for the next ones another', async () => {
    const { net, exchange } = start()
    net.answer(`/book?token_id=${YES_ID}`, reads.nomineeBook)
    exchange.watchBook(UP, () => {})
    await until(() => net.sockets.length === 1 && net.socket.sent.length > 0)
    exchange.watchBook(YES, () => {})
    await until(() => frames(net.socket).length > 1)
    expect(frames(net.socket)).toEqual([
      expect.objectContaining({ type: 'market', assets_ids: [UP_ID] }),
      expect.objectContaining({ operation: 'subscribe', assets_ids: [YES_ID] }),
    ])
  })

  it('keeps a book as the exchange does', async () => {
    const { net, exchange } = start()
    let last: Book | null = null
    exchange.watchBook(UP, (news) => (last = news))
    await until(() => net.sockets.length === 1 && net.socket.sent.length > 0)
    play(net.socket)
    await until(() => last !== null)
    const numbers = (side: Array<{ price: string; size: string }>) =>
      side
        .map(({ price, size }) => [Number(price), Number(size)])
        .sort(([a], [b]) => a - b)
    const mine = last as Book | null
    const told = (side: Book['bids'] = []) =>
      side.map(([price, size]) => [price, size]).sort(([a], [b]) => a - b)
    expect(told(mine?.bids)).toEqual(numbers(book.check.bids))
    expect(told(mine?.asks)).toEqual(numbers(book.check.asks))
  })

  it('asks for a book again when a change is missing', async () => {
    const { net, exchange } = start()
    exchange.watchBook(UP, () => {})
    await until(() => net.sockets.length === 1 && net.socket.sent.length > 0)
    play(net.socket, book.frames.slice(0, 5))
    play(net.socket, book.frames.slice(9, 10))
    await until(() => frames(net.socket).length > 2)
    expect(frames(net.socket).slice(1)).toEqual([
      expect.objectContaining({ operation: 'unsubscribe' }),
      expect.objectContaining({ operation: 'subscribe', assets_ids: [UP_ID] }),
    ])
  })

  it('goes by the middle of the best two prices', async () => {
    const { net, exchange } = start()
    const heard: Array<Ticker> = []
    exchange.watchTicker(UP, (news) => heard.push(news))
    await until(() => net.sockets.length === 1 && net.socket.sent.length > 0)
    // Its trades come only to whoever asked for the answer they were in.
    expect(frames(net.socket)[0].assets_ids).toEqual([UP_ID, DOWN_ID])
    play(net.socket, book.frames.slice(0, 3))
    await until(() => heard.some(({ last }) => last === 0.525))
    expect(heard.at(-1)).toMatchObject({ bid: 0.52, ask: 0.53 })
    // The change is worked out from what it was yesterday, not told again.
    const { change24h } = heard[heard.length - 1]
    expect(change24h).toBeCloseTo(5, 6)
  })

  it('tells a trade in the other answer the other way around', async () => {
    const { net, exchange } = start()
    const ours: Array<Trade> = []
    const other: Array<Trade> = []
    net.answer('/v2/trades?condition=', { data: [] })
    exchange.watchTrades(UP, (news) => ours.push(...news))
    exchange.watchTrades(DOWN, (news) => other.push(...news))
    await until(() => net.sockets.length === 1 && net.socket.sent.length > 0)
    play(net.socket, book.frames.slice(155))
    await until(() => ours.length > 1 && other.length > 1)
    expect(ours[0]).toMatchObject({ side: 'buy', price: 0.54, size: 10 })
    expect(other[0]).toMatchObject({ side: 'sell', price: 0.46, size: 10 })
  })
})

describe('when Polymarket says no', () => {
  it('knows what is a no, whatever its status', () => {
    expect(refusal(200, { success: true })).toBeNull()
    expect(refusal(200, { success: false, errorMsg: 'x' })?.said).toBe('x')
    expect(refusal(200, { success: true, errorMsg: 'x' })?.said).toBe('x')
    expect(refusal(401, { error: 'Unauthorized' })?.kind).toBe('key')
    expect(refusal(404, null)?.kind).toBe('gone')
    expect(refusal(500, null)?.kind).toBe('network')
    expect(refusal(400, { error: 'Duplicated.' })?.kind).toBe('network')
  })

  it('waits as long as it is told to', () => {
    expect(
      refusal(429, { error: 'Too Many Requests', retry_after_seconds: 3 }),
    ).toMatchObject({ kind: 'busy', retryAfterMs: 3_000 })
  })

  it('knows an order that stays from one that is over', () => {
    const no = (why: string) =>
      refusal(200, { not_canceled: { '0x1': why } })?.kind
    expect(no('Order not found or already canceled')).toBe('gone')
    expect(no('trading is cancel-only, try later')).toBe('refused')
    expect(refusal(200, { not_canceled: {} })).toBeNull()
  })
})
