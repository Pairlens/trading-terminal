// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { linePriceAt } from '@pairlens/notification-engine/line-touch'
import { areSameLines, canBeWatched, towardsNow, watchedOf } from '../watched'
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'
import type { ChartTime } from '../watched'

const HOUR = 3_600_000
const bars = Array.from({ length: 10 }, (_, i) => ({ ts: i * HOUR }))
const time: ChartTime = { bars, step: HOUR, isLog: false }

const drawing = (more: Record<string, unknown>) =>
  ({
    id: 'd',
    color: '#e4b754',
    lineWidth: 2,
    visible: true,
    ...more,
  }) as unknown as DrawingObject

/** From 100 at the first candle to 110 at the sixth: two dollars a candle. */
const two = [
  { ts: 0, price: 100 },
  { ts: 5 * HOUR, price: 110 },
]

const pricesAt = (one: DrawingObject, at: number, how = time) =>
  watchedOf(one, how)?.lines.map((line) => {
    const price = linePriceAt(line, at, how.isLog)
    return price === null ? null : Number(price.toFixed(6))
  })

describe('what an alert keeps of a drawing', () => {
  test('a horizontal line is its price, wherever it starts', () => {
    expect(pricesAt(drawing({ type: 'hline', price: 7 }), 99 * HOUR)).toEqual([
      7,
    ])
    const ray = drawing({ type: 'hray', price: 7, ts: 3 * HOUR })
    expect(pricesAt(ray, 2 * HOUR)).toEqual([null])
    expect(pricesAt(ray, 99 * HOUR)).toEqual([7])
  })

  test('a line goes as far as it is drawn', () => {
    const at = 20 * HOUR
    expect(pricesAt(drawing({ type: 'line', points: two }), at)).toEqual([null])
    expect(pricesAt(drawing({ type: 'ray', points: two }), at)).toEqual([140])
    expect(pricesAt(drawing({ type: 'xline', points: two }), at)).toEqual([140])
  })

  test('a ray that was drawn backwards goes back', () => {
    const back = drawing({ type: 'ray', points: [two[1], two[0]] })
    expect(pricesAt(back, 20 * HOUR)).toEqual([null])
    expect(pricesAt(back, 2 * HOUR)).toEqual([104])
  })

  test('where candles are missing, it is where the chart shows it', () => {
    // Nobody traded for ten hours after the fifth candle.
    const gap = [0, 1, 2, 3, 4, 15, 16].map((hour) => ({ ts: hour * HOUR }))
    const line = drawing({
      type: 'xline',
      points: [
        { ts: 0, price: 100 },
        { ts: 4 * HOUR, price: 108 },
      ],
    })
    // The candle at 16 is the seventh one: six steps of two dollars.
    const how = { ...time, bars: gap }
    expect(pricesAt(line, 16 * HOUR, how)).toEqual([112])
    expect(pricesAt(line, 17 * HOUR, how)).toEqual([114])
  })

  test('a falling line is kept, although it ends below zero', () => {
    const line = drawing({
      type: 'xline',
      points: [
        { ts: 8 * HOUR, price: 100 },
        { ts: 9 * HOUR, price: 90 },
      ],
    })
    expect(pricesAt(line, 10 * HOUR)).toEqual([80])
    expect(pricesAt(line, 30 * HOUR)).toEqual([null])
  })

  test('on a logarithmic scale it is straight there', () => {
    const line = drawing({
      type: 'xline',
      points: [
        { ts: 0, price: 100 },
        { ts: 9 * HOUR, price: 200 },
      ],
    })
    expect(pricesAt(line, 18 * HOUR, { ...time, isLog: true })).toEqual([400])
  })

  test('a channel is its two sides', () => {
    const channel = drawing({
      type: 'channel',
      points: [...two, { ts: 5 * HOUR, price: 90 }],
      extend: 'right',
    })
    expect(pricesAt(channel, 10 * HOUR)).toEqual([120, 100])
  })

  test('a Fibonacci is its levels, and says which', () => {
    const fib = drawing({
      type: 'fibonacci',
      points: [
        { ts: 0, price: 100 },
        { ts: HOUR, price: 200 },
      ],
      levels: [0, 0.5, 1],
      zeroAt: 'end',
    })
    const lines = watchedOf(fib, time)?.lines ?? []
    expect(lines.map((line) => [line.label, line.points[0].price])).toEqual([
      ['0', 200],
      ['0.5', 150],
      ['1', 100],
    ])
  })
})

describe('who gets a bell', () => {
  const line = drawing({ type: 'ray', points: two })
  test('lines do, a brush and a box do not', () => {
    expect(canBeWatched(line, true)).toBe(true)
    expect(
      canBeWatched(drawing({ type: 'rectangle', points: two }), true),
    ).toBe(false)
  })

  test('nobody knows a slanted line by the clock when nights are left out', () => {
    expect(canBeWatched(line, false)).toBe(false)
    expect(canBeWatched(drawing({ type: 'hline', price: 7 }), false)).toBe(true)
  })

  test('straight up is no price', () => {
    const up = drawing({ type: 'line', points: [two[0], { ts: 0, price: 9 }] })
    expect(canBeWatched(up, true)).toBe(false)
  })
})

describe('a line that ended goes on to where it is watched', () => {
  const now = 9 * HOUR
  test('and one that is there already stays as it is', () => {
    expect(towardsNow(drawing({ type: 'ray', points: two }), now)).toBeNull()
    expect(towardsNow(drawing({ type: 'line', points: two }), HOUR)).toBeNull()
    expect(towardsNow(drawing({ type: 'hline', price: 7 }), now)).toBeNull()
  })

  test('to the right, also when it was drawn from the right', () => {
    const line = drawing({ type: 'line', points: [two[1], two[0]] })
    const patch = towardsNow(line, now)
    expect(patch).toMatchObject({ type: 'ray', points: two })
    expect(pricesAt({ ...line, ...patch } as DrawingObject, now)).toEqual([118])
  })

  test('a channel keeps its third point', () => {
    const third = { ts: 0, price: 90 }
    const channel = drawing({ type: 'channel', points: [...two, third] })
    expect(towardsNow(channel, now)).toEqual({
      extend: 'right',
      points: [...two, third],
    } as Partial<DrawingObject>)
  })
})

test('one more candle is no other line, and a dollar is', () => {
  const line = drawing({ type: 'ray', points: two })
  const was = watchedOf(line, time)!
  const later = [...bars, { ts: 10 * HOUR }]
  const same = watchedOf(line, { ...time, bars: later })!
  expect(areSameLines(was, same, 11 * HOUR)).toBe(true)
  const moved = drawing({
    type: 'ray',
    points: [two[0], { ts: 5 * HOUR, price: 111 }],
  })
  expect(areSameLines(was, watchedOf(moved, time)!, 11 * HOUR)).toBe(false)
  expect(
    areSameLines(was, watchedOf({ ...line, label: 'Trend' }, time)!, 0),
  ).toBe(false)
})
