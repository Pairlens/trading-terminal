// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import {
  BIG_TRADE_WINDOW_MS,
  BigTradeTape,
  flowOf,
  sizeFor,
} from '../big-trades'
import type { Trade } from '@pairlens/market-engine/types'

const NOW = 1_798_330_000_000
let next = 0
const print = (
  side: Trade['side'],
  size: number,
  ts: number,
  price = 100,
): Trade => ({ id: String(next++), side, size, price, ts })

describe('BigTradeTape', () => {
  it('puts the fills of one order back together', () => {
    const tape = new BigTradeTape()
    tape.add('okx', [
      print('buy', 100, NOW - 5_000, 100),
      print('buy', 300, NOW - 4_950, 102),
      print('buy', 100, NOW - 4_880, 104),
    ])
    const [order, ...rest] = tape.read(0, NOW)
    expect(rest).toEqual([])
    expect(order.notional).toBe(100 * 100 + 300 * 102 + 100 * 104)
    expect(order.price).toBeCloseTo(102, 10)
    expect(order.ts).toBe(NOW - 5_000)
  })

  it('keeps apart the other side, another venue and a later order', () => {
    const tape = new BigTradeTape()
    tape.add('okx', [
      print('buy', 100, NOW - 5_000),
      print('sell', 100, NOW - 4_990),
      print('sell', 100, NOW - 4_000),
    ])
    tape.add('kraken', [print('buy', 100, NOW - 5_000)])
    expect(tape.read(0, NOW)).toHaveLength(4)
  })

  it('joins fills that arrive in two messages, and counts none twice', () => {
    const tape = new BigTradeTape()
    const first = print('buy', 100, NOW - 1_000)
    tape.add('okx', [first])
    tape.add('okx', [first, print('buy', 100, NOW - 950)])
    expect(tape.read(0, NOW).map((order) => order.notional)).toEqual([20_000])
  })

  it('measures contracts in coins', () => {
    const tape = new BigTradeTape()
    tape.add('okx-futures', [print('buy', 10, NOW, 50_000)], {
      contractSize: 0.01,
    })
    expect(tape.read(0, NOW)[0].notional).toBe(5_000)
  })

  it('counts in dollars what is priced in something else', () => {
    const tape = new BigTradeTape()
    tape.add('okx', [print('buy', 100, NOW, 0.03)], { rate: 50_000 })
    expect(tape.read(0, NOW)[0]).toMatchObject({
      notional: 150_000,
      price: 0.03,
    })
  })

  it('lets go of what is older than its window and smaller than asked', () => {
    const tape = new BigTradeTape()
    tape.add('okx', [
      print('buy', 1_000, NOW - BIG_TRADE_WINDOW_MS - 1),
      print('buy', 10, NOW - 60_000),
      print('sell', 1_000, NOW - 30_000),
    ])
    expect(tape.read(50_000, NOW).map((order) => order.side)).toEqual(['sell'])
  })
})

describe('what the list adds up to', () => {
  it('is bought minus sold', () => {
    const tape = new BigTradeTape()
    tape.add('okx', [
      print('buy', 100, NOW - 9_000),
      print('sell', 250, NOW - 5_000),
    ])
    expect(flowOf(tape.read(0, NOW))).toEqual({
      bought: 10_000,
      sold: 25_000,
      net: -15_000,
    })
  })
})

describe('sizeFor', () => {
  it('goes by what the pair trades in a day', () => {
    expect(sizeFor(250_000_000)).toBe(25_000)
    expect(sizeFor(2_000_000)).toBe(500)
    expect(sizeFor(40_000_000_000)).toBe(1_000_000)
    expect(sizeFor(null)).toBe(10_000)
  })
})
