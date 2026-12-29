// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, test } from 'bun:test'

import { CORE_NOTIFICATION_STEPS } from '../core-steps'
import { evaluateRule } from '../evaluator'
import { linePriceAt, lineTouched, readLineTouch } from '../line-touch'
import { clearRegistry, registerStepTypes } from '../step-registry'
import { validateRule } from '../validator'
import type { LineTouchData, WatchedLine } from '../line-touch'
import type { NotificationRuleDSL } from '../types'

const HOUR = 3_600_000

const level = (
  price: number,
  more: Partial<WatchedLine> = {},
): WatchedLine => ({
  points: [
    { ts: 0, price },
    { ts: HOUR, price },
  ],
  ...more,
})
/** Ten dollars up every hour, from 100. */
const rising: WatchedLine = {
  points: [
    { ts: 0, price: 100 },
    { ts: HOUR, price: 110 },
  ],
}
const drawn = (...lines: Array<WatchedLine>): LineTouchData => ({
  drawingId: 'd',
  drawing: 'line',
  lines,
})

describe('where a line is', () => {
  test('it goes on past its two points, unless it says where it ends', () => {
    expect(linePriceAt(rising, 3 * HOUR)).toBe(130)
    expect(linePriceAt(rising, -HOUR)).toBe(90)
    expect(linePriceAt({ ...rising, until: HOUR }, 3 * HOUR)).toBeNull()
    expect(linePriceAt({ ...rising, from: 0 }, -HOUR)).toBeNull()
  })

  test('nothing costs less than nothing', () => {
    expect(linePriceAt(rising, -20 * HOUR)).toBeNull()
  })

  test('on a scale of percents it is straight in percents', () => {
    const doubling: WatchedLine = {
      points: [
        { ts: 0, price: 100 },
        { ts: HOUR, price: 200 },
      ],
    }
    expect(linePriceAt(doubling, 2 * HOUR, true)).toBe(400)
    expect(linePriceAt(doubling, 2 * HOUR)).toBe(300)
  })
})

describe('coming to a line', () => {
  const at = 0
  test('from below, from above, and right onto it', () => {
    const line = drawn(level(100))
    expect(
      lineTouched(line, { price: 99, at }, { price: 101, at }),
    ).not.toBeNull()
    expect(
      lineTouched(line, { price: 101, at }, { price: 99, at }),
    ).not.toBeNull()
    expect(
      lineTouched(line, { price: 99, at }, { price: 100, at }),
    ).not.toBeNull()
  })

  test('staying on one side, or leaving it, is no news', () => {
    const line = drawn(level(100))
    expect(lineTouched(line, { price: 99, at }, { price: 99.9, at })).toBeNull()
    expect(lineTouched(line, { price: 100, at }, { price: 105, at })).toBeNull()
  })

  test('a rising line runs into a price that stands still', () => {
    expect(
      lineTouched(
        drawn(rising),
        { price: 105, at: 0 },
        { price: 105, at: HOUR },
      )?.price,
    ).toBe(110)
  })

  test('of two in one jump it is the one the price is at', () => {
    const line = drawn(
      level(100, { label: '0.5' }),
      level(102, { label: '0.618' }),
    )
    expect(
      lineTouched(line, { price: 99, at }, { price: 102.1, at })?.line.label,
    ).toBe('0.618')
  })

  test('a line that has ended is not there any more', () => {
    const line = drawn({ ...rising, until: HOUR })
    expect(
      lineTouched(
        line,
        { price: 90, at: 2 * HOUR },
        { price: 150, at: 2 * HOUR + 1 },
      ),
    ).toBeNull()
  })
})

describe('a rule about a line', () => {
  beforeEach(() => {
    clearRegistry()
    registerStepTypes(CORE_NOTIFICATION_STEPS)
  })

  const rule: NotificationRuleDSL = {
    version: 1,
    id: 'r',
    name: 'BTC-USDT',
    steps: [
      {
        id: 'e',
        type: 'line-touch',
        position: { x: 0, y: 0 },
        data: { ...drawn(rising), name: 'Channel' },
      },
      { id: 'c', type: 'local-toast', position: { x: 0, y: 0 }, data: {} },
    ],
    edges: [{ id: 'x', source: 'e', target: 'c' }],
    createdAt: 0,
    updatedAt: 0,
  }
  const binding = {
    id: 'b',
    ruleId: 'r',
    pair: 'BTC-USDT',
    market: 'okx',
    enabled: true,
    createdAt: 0,
  }
  const tick = (price: number, at: number, before?: [number, number]) =>
    evaluateRule(rule, binding, {
      eventType: 'line-touch',
      timestamp: at,
      pair: 'BTC-USDT',
      market: 'okx',
      price,
      prevPrice: before?.[0],
      data: before ? { prevAt: before[1] } : {},
    })

  test('rings when the price gets there, and says to what', () => {
    expect(tick(111, HOUR, [105, 0]).message).toBeNull()
    const { shouldFire, message } = tick(121, 2 * HOUR, [119, 2 * HOUR - 1])
    expect(shouldFire).toBe(true)
    expect(message?.title).toBe('BTC-USDT reached your Channel')
  })

  test('the first price of a day says nothing', () => {
    expect(tick(100, 0).shouldFire).toBe(false)
  })

  test('is only valid with a line in it', () => {
    expect(validateRule(rule).valid).toBe(true)
    const empty = structuredClone(rule)
    empty.steps[0].data = { drawingId: 'd', lines: [{ points: [] }] }
    expect(validateRule(empty).valid).toBe(false)
  })
})

test('what somebody else wrote is read with care', () => {
  expect(readLineTouch({})).toBeNull()
  expect(readLineTouch({ lines: 'all of them' })).toBeNull()
  expect(
    readLineTouch({ lines: [{ points: [{ ts: 0, price: -1 }, null] }] }),
  ).toBeNull()
  expect(readLineTouch({ lines: [level(5), 7] })?.lines).toHaveLength(1)
})
