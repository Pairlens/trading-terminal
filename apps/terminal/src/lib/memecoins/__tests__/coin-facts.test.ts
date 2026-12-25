// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { lookAlikesOf, movesOf, peakOf, tradedLately } from '../coin-facts'
import { NOW, coin, flow } from './coin'

const aged = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString()

describe('movesOf', () => {
  const all = {
    m5: flow({ priceChangePercent: 1 }),
    h1: flow({ priceChangePercent: 2 }),
    h6: flow({ priceChangePercent: 3 }),
    h24: flow({ priceChangePercent: 40 }),
  }
  const ids = (minutes: number) =>
    movesOf(coin({ createdAt: aged(minutes), flow: all }), NOW).map(
      (move) => move.id,
    )

  test('a window longer than its life is not one of its moves', () => {
    expect(ids(3)).toEqual(['launch'])
    expect(ids(40)).toEqual(['m5', 'launch'])
    expect(ids(120)).toEqual(['m5', 'h1', 'launch'])
    expect(ids(600)).toEqual(['m5', 'h1', 'h6', 'launch'])
    // After a day the last number is a day again, not a launch.
    expect(ids(3000)).toEqual(['m5', 'h1', 'h6', 'h24'])
  })

  test('nobody traded means it did not move, not that we do not know', () => {
    const token = coin({ createdAt: aged(120), flow: { h1: all.h1 } })
    expect(movesOf(token, NOW)).toEqual([
      { id: 'm5', percent: 0 },
      { id: 'h1', percent: 2 },
    ])
  })

  test('trades without a move are left out rather than called zero', () => {
    const token = coin({
      createdAt: aged(30),
      flow: { m5: flow({ priceChangePercent: null }) },
    })
    expect(movesOf(token, NOW)).toEqual([])
  })

  test('a legend is read over an hour, a day and a week', () => {
    const token = coin({
      stage: 'legendary',
      createdAt: null,
      flow: all,
      history: {
        week: [],
        weekChangePercent: -6,
        low24hUsd: null,
        high24hUsd: null,
        fromHighPercent: null,
      },
    })
    expect(movesOf(token, NOW).map((move) => move.id)).toEqual([
      'h1',
      'h24',
      'week',
    ])
  })
})

describe('tradedLately', () => {
  test('the last five minutes, or the hour when they were quiet', () => {
    const quiet = flow({ buys: 0, sells: 0, volumeUsd: 0 })
    const lately = (patch: Parameters<typeof coin>[0]) =>
      tradedLately(coin(patch))?.id
    expect(lately({ flow: { m5: flow(), h1: flow() } })).toBe('m5')
    expect(lately({ flow: { m5: quiet, h1: flow() } })).toBe('h1')
    expect(lately({ flow: { h1: flow() } })).toBe('h1')
    expect(lately({ flow: { m5: quiet } })).toBe('m5')
    expect(lately({ flow: {} })).toBeUndefined()
  })
})

describe('lookAlikesOf', () => {
  const picture = 'https://ipfs.io/ipfs/bafybeifvna7lq2fzq9kq0cpw8pump'
  const mine = coin({ address: 'mine', createdAt: aged(10), iconUrl: picture })
  const other = (patch: Parameters<typeof coin>[0]) =>
    coin({ address: 'other', symbol: 'ELSE', iconUrl: null, ...patch })

  test('the same ticker, however it is dressed up', () => {
    expect(
      lookAlikesOf(mine, [mine, other({ symbol: '$speedy\u200b' })]).count,
    ).toBe(1)
    expect(lookAlikesOf(mine, [mine, other({ symbol: 'SPEEDY2' })])).toEqual({
      count: 0,
      first: null,
    })
  })

  test('the same picture under another name, whoever serves it', () => {
    const copy = other({
      iconUrl: 'https://cdn.example/bafybeifvna7lq2fzq9kq0cpw8pump?w=64',
    })
    expect(lookAlikesOf(mine, [copy]).count).toBe(1)
    // A coin without a picture looks like nobody.
    expect(
      lookAlikesOf(other({ address: 'a' }), [
        other({ address: 'b', symbol: 'B' }),
      ]).count,
    ).toBe(0)
  })

  test('who came first', () => {
    const at = (minutes: number | null) =>
      other({
        symbol: 'SPEEDY',
        createdAt: minutes === null ? null : aged(minutes),
      })
    expect(lookAlikesOf(mine, [at(4)]).first).toBe(true)
    expect(lookAlikesOf(mine, [at(30)]).first).toBe(false)
    expect(lookAlikesOf(mine, [at(null)]).first).toBeNull()
  })

  test('a coin in two lists at once is not its own copy, nor two', () => {
    const twice = other({ symbol: 'SPEEDY' })
    expect(lookAlikesOf(mine, [mine, twice, twice, mine]).count).toBe(1)
  })
})

describe('peakOf', () => {
  const bar = (high: number) => ({ time: NOW, open: 1, high, low: 1, close: 1 })
  const chart = { bars: [bar(3), bar(5)], barMs: 5 * 60_000 }
  const worth = { priceUsd: 2, marketCapUsd: 20_000 }

  test('the top of its chart, in the money of its market cap', () => {
    expect(peakOf(coin(worth), chart, NOW)).toBe(50_000)
    // Higher now than in any bar that was read.
    expect(peakOf(coin({ ...worth, priceUsd: 10 }), chart, NOW)).toBe(20_000)
  })

  test('nobody can say for a coin older than its chart', () => {
    const old = coin({ ...worth, createdAt: aged(301) })
    expect(peakOf(old, chart, NOW)).toBeNull()
    expect(peakOf(coin({ ...worth, createdAt: null }), chart, NOW)).toBeNull()
    expect(peakOf(coin({ ...worth, priceUsd: null }), chart, NOW)).toBeNull()
  })
})
