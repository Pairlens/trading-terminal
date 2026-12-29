// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { decimalsOf, orderOfDrawing } from '../ticket-of'
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'

const bars = (...closes: Array<number>) => closes.map((close) => ({ close }))

const position = (
  type: 'long-position' | 'short-position',
  [entry, target, stop]: [number, number, number?],
): DrawingObject =>
  ({
    id: 'one',
    type,
    points: [
      { ts: 1, price: entry },
      { ts: 2, price: target },
    ],
    ...(stop === undefined ? {} : { stop }),
    color: '#fff',
    lineWidth: 1,
    visible: true,
    locked: false,
  }) satisfies DrawingObject

describe('how many decimals the exchange writes', () => {
  it('is the most any candle has', () => {
    expect(decimalsOf(bars(60000, 60000.5, 59999.25))).toBe(2)
    expect(decimalsOf(bars(60000, 61000))).toBe(0)
    expect(decimalsOf([])).toBe(0)
  })

  it('reads a price that JavaScript writes with a power', () => {
    expect(decimalsOf(bars(1.25e-7))).toBe(9)
    expect(decimalsOf(bars(3e-20))).toBe(12)
  })
})

describe('the order in a drawing', () => {
  it('waits at the entry, in prices the exchange can take', () => {
    expect(
      orderOfDrawing(
        position('long-position', [48900.123, 49800.456, 48600.789]),
        bars(49077.6),
      ),
    ).toEqual({
      side: 'buy',
      price: 48900.1,
      exits: { target: '49800.5', stop: '48600.8' },
    })
  })

  it('goes at the market price when the entry is where the price is', () => {
    const long = position('long-position', [49090, 49800, 48600])
    expect(orderOfDrawing(long, bars(49077.6))?.price).toBeNull()
    expect(orderOfDrawing(long, bars(48900))?.price).toBe(49090)
  })

  it('waits for a price close by when the whole trade is that small', () => {
    const quick = position('long-position', [59978, 60022, 59956])
    expect(orderOfDrawing(quick, bars(60000))?.price).toBe(59978)
    expect(orderOfDrawing(quick, bars(59980))?.price).toBeNull()
  })

  it('sells a short, and leaves out a stop that is not there', () => {
    expect(
      orderOfDrawing(position('short-position', [100, 90]), bars(95)),
    ).toEqual({ side: 'sell', price: 100, exits: { target: '90', stop: '' } })
  })

  it('is in nothing else that can be drawn', () => {
    const long = position('long-position', [1, 2])
    const line = { ...long, type: 'line' } as DrawingObject
    expect(orderOfDrawing(line, bars(1))).toBeNull()
  })
})
