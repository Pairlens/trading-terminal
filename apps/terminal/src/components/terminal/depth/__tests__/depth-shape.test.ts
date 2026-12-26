// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { H, W, depthOf, pathOf, priceAt, waitingAt, xOf } from '../depth-shape'

const bids = [
  { price: 99, size: 1 },
  { price: 98.5, size: 2 },
  { price: 98, size: 4 },
]
const asks = [
  { price: 101, size: 3 },
  { price: 102, size: 1 },
]

describe('depthOf', () => {
  test('one empty side is no depth at all', () => {
    expect(depthOf([], asks)).toBeNull()
    expect(depthOf(bids, [])).toBeNull()
  })

  test('the shorter side sets how far both reach', () => {
    const long = Array.from({ length: 400 }, (_, i) => ({
      price: 1000 - i * 0.1,
      size: 1,
    }))
    const short = Array.from({ length: 50 }, (_, i) => ({
      price: 1000.1 + i * 0.1,
      size: 1,
    }))
    const depth = depthOf(long, short)
    expect(depth?.reach).toBeCloseTo(4.95, 6)
    // About as many levels on each side, not 400 against 50.
    expect(depth?.bidTotal).toBe(50)
    expect(depth?.askTotal).toBe(50)
  })

  test('a book of one price each still has a width', () => {
    const depth = depthOf([{ price: 100, size: 1 }], [{ price: 100, size: 2 }])
    expect(depth?.reach).toBeCloseTo(0.2, 6)
    expect(depth && pathOf(depth, 'ask')).toStartWith(`M${W / 2} ${H}`)
  })
})

describe('the picture', () => {
  const at = (levels: typeof bids) =>
    levels.map((level) => ({ ...level, price: level.price + 900 }))
  const depth = depthOf(at(bids), at(asks))
  if (!depth) throw new Error('no depth')

  test('ends where the shorter side ends', () => {
    expect(depth.reach).toBe(2)
    expect(xOf(depth, 998)).toBe(0)
    expect(xOf(depth, 1002)).toBe(W)
  })

  test('the middle stands in the middle, and prices map both ways', () => {
    expect(xOf(depth, depth.mid)).toBe(W / 2)
    expect(priceAt(depth, xOf(depth, 1001))).toBeCloseTo(1001, 9)
  })

  test('each side closes on its own edge', () => {
    expect(pathOf(depth, 'bid')).toEndWith(`H0V${H}z`)
    expect(pathOf(depth, 'ask')).toEndWith(`H${W}V${H}z`)
  })

  test('reads what waits up to a price', () => {
    expect(waitingAt(depth, 998.7)).toEqual({ side: 'bid', total: 1 })
    expect(waitingAt(depth, 998)).toEqual({ side: 'bid', total: 7 })
    expect(waitingAt(depth, 1001.5)).toEqual({ side: 'ask', total: 3 })
    // Between the best two nobody waits.
    expect(waitingAt(depth, 1000.2)).toBeNull()
  })
})
