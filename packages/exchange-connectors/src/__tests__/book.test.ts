// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** A book in each of the ways exchanges tell one. */
import { describe, expect, it } from 'bun:test'
import { BookKeeper } from '../core/book'
import type { BookNews } from '../format'

const whole = (seq?: number): BookNews => ({
  whole: true,
  bids: [
    [99, 1],
    [100, 2],
    [98, 3],
  ],
  asks: [
    [102, 1],
    [101, 2],
  ],
  seq,
  ts: 1,
})
const bid = (price: number, size: number, more: Partial<BookNews> = {}) => ({
  bids: [[price, size]] as BookNews['bids'],
  asks: [],
  ...more,
})
const prices = (keeper: BookKeeper) => {
  const { bids, asks } = keeper.top(10)
  return [bids.map(([p]) => p), asks.map(([p]) => p)]
}

describe('a book', () => {
  it('has the best first, whatever order they came in', () => {
    const keeper = new BookKeeper()
    expect(keeper.take(whole())).toBe('in')
    expect(prices(keeper)).toEqual([
      [100, 99, 98],
      [101, 102],
    ])
  })

  it('adds, changes and takes away', () => {
    const keeper = new BookKeeper()
    keeper.take(whole())
    keeper.take(bid(99.5, 7))
    keeper.take(bid(100, 5))
    keeper.take(bid(98, 0))
    keeper.take(bid(97, 0))
    expect(keeper.top(10).bids).toEqual([
      [100, 5],
      [99.5, 7],
      [99, 1],
    ])
  })

  it('does not change under whoever has it', () => {
    const keeper = new BookKeeper()
    keeper.take(whole())
    const before = keeper.top(10)
    const copy = structuredClone(before)
    keeper.take(bid(100, 9))
    keeper.take(bid(100.5, 9))
    expect(before).toEqual(copy)
  })

  it('waits for the whole of it', () => {
    expect(new BookKeeper().take(bid(1, 1))).toBe('early')
  })

  it('takes away by place, as the book was before (Hyperliquid)', () => {
    const keeper = new BookKeeper()
    keeper.take(whole())
    keeper.take(bid(99.5, 7, { gone: [[0, 2], [1]] }))
    expect(prices(keeper)).toEqual([[99.5, 99], [101]])
  })

  it('misses a place that is not there', () => {
    const keeper = new BookKeeper()
    keeper.take(whole())
    expect(keeper.take(bid(99.5, 7, { gone: [[3], []] }))).toBe('gap')
  })

  it('follows a number that names the one before (OKX, Crypto.com)', () => {
    const keeper = new BookKeeper()
    keeper.take(whole(10))
    expect(keeper.take(bid(97, 1, { after: 10, seq: 15 }))).toBe('in')
    // A sign of life, and a server that starts to count anew.
    expect(keeper.take({ bids: [], asks: [], after: 15, seq: 15 })).toBe('in')
    expect(keeper.take(bid(96, 1, { after: 15, seq: 3 }))).toBe('in')
    expect(keeper.take(bid(95, 1, { after: 4, seq: 5 }))).toBe('gap')
  })

  it('joins a stream to a book by request (Binance, KuCoin, MEXC)', () => {
    const keeper = new BookKeeper({ whole: { to: '/', read: () => whole() } })
    keeper.take(whole(100))
    expect(keeper.take(bid(100, 77, { from: 90, seq: 99 }))).toBe('in')
    expect(keeper.top(1).bids).toEqual([[100, 2]])
    expect(keeper.take(bid(100, 8, { from: 98, seq: 103 }))).toBe('in')
    expect(keeper.top(1).bids).toEqual([[100, 8]])
    expect(keeper.take(bid(100, 9, { from: 104, seq: 104 }))).toBe('in')
    expect(keeper.take(bid(100, 10, { from: 106, seq: 107 }))).toBe('gap')
  })

  it('misses what lies between the request and the stream', () => {
    const keeper = new BookKeeper({ whole: { to: '/', read: () => whole() } })
    keeper.take(whole(100))
    expect(keeper.take(bid(1, 1, { from: 105, seq: 107 }))).toBe('gap')
  })

  it('goes by the one before once it has joined (Binance futures)', () => {
    const keeper = new BookKeeper({ whole: { to: '/', read: () => whole() } })
    keeper.take(whole(100))
    const next = (from: number, seq: number, after: number) =>
      keeper.take(bid(97, 1, { from, seq, after }))
    expect(next(80, 95, 79)).toBe('in')
    expect(next(99, 110, 95)).toBe('in')
    expect(next(115, 120, 110)).toBe('in')
    expect(next(121, 130, 119)).toBe('gap')
  })

  it('drops what falls out of its depth, and adds up (Kraken)', () => {
    const keeper = new BookKeeper({
      keep: 3,
      checksum: ({ bids }) => bids.reduce((sum, [price]) => sum + price, 0),
    })
    keeper.take(whole())
    expect(keeper.take(bid(100.5, 1, { checksum: 299.5 }))).toBe('in')
    expect(prices(keeper)[0]).toEqual([100.5, 100, 99])
    expect(keeper.take(bid(99.9, 1, { checksum: 1 }))).toBe('gap')
  })

  it('knows nothing of what is behind the last level it was given (Binance)', () => {
    const keeper = new BookKeeper()
    keeper.take({ ...whole(), upTo: 3 })
    // Three bids of three: there are more, and nobody said which.
    expect(keeper.take(bid(97, 5))).toBe('in')
    expect(prices(keeper)[0]).toEqual([100, 99, 98])
    // Two asks of three are all there are.
    keeper.take({ bids: [], asks: [[150, 1]] })
    expect(prices(keeper)[1]).toEqual([101, 102, 150])
    // What went away up there does not bring back what we did not see.
    expect(keeper.take(bid(100, 0))).toBe('in')
    expect(keeper.take(bid(99, 0))).toBe('gap')
  })

  it('does not trust itself when bid and ask stay crossed', () => {
    const keeper = new BookKeeper()
    keeper.take(whole())
    const taken = Array.from({ length: 7 }, () => keeper.take(bid(105, 1)))
    expect(taken[0]).toBe('in')
    expect(taken.at(-1)).toBe('gap')
  })
})
