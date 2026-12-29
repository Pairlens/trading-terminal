// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeAll, describe, expect, test } from 'bun:test'

import { CORE_NOTIFICATION_STEPS } from '@pairlens/notification-engine/core-steps'
import { matchesEventFilter } from '@pairlens/notification-engine/evaluator'
import {
  buildLineAlertGraph,
  buildSimpleAlertGraph,
} from '@pairlens/notification-engine/simple-alerts'
import { registerStepTypes } from '@pairlens/notification-engine/step-registry'
import { barMs, rehearsalPlan, rehearse } from '../rehearsal'
import { testPayload } from '../test-payload'
import type { NotificationStepDSL } from '@pairlens/notification-engine/types'
import type { AlertBar } from '../rehearsal'

const ON = { pair: 'BTC-USDT', market: 'okx' }
const CHANNELS = { toast: true, os: false, telegram: false }
const START = Date.UTC(2026, 11, 1)

beforeAll(() => registerStepTypes(CORE_NOTIFICATION_STEPS))

/** Candles through these closes, each opening where the last one ended. */
function candles(closes: Array<number>, timeframe = '1h'): Array<AlertBar> {
  return closes.slice(1).map((close, index) => {
    const open = closes[index]
    return {
      ts: START + index * barMs(timeframe),
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      volume: 1,
    }
  })
}

const level = (direction: 'above' | 'below', price: number) =>
  buildSimpleAlertGraph({
    kind: 'price-level',
    direction,
    price,
    channels: CHANNELS,
  })

const move = (
  direction: 'up' | 'down' | 'either',
  percent: number,
  window: '1h' | '24h' | '5m' = '24h',
) =>
  buildSimpleAlertGraph({
    kind: 'percent-move',
    direction,
    percent,
    window,
    channels: CHANNELS,
  })

const step = (
  id: string,
  type: string,
  data: Record<string, unknown> = {},
): NotificationStepDSL => ({ id, type, data, position: { x: 0, y: 0 } })

describe('a price level', () => {
  test('rings when the price gets there, not while it stays there', () => {
    const bars = candles([90, 95, 105, 110, 108, 95, 104])
    const said = rehearse(level('above', 100), bars, ON)
    expect(said?.rings.map((ring) => ring.index)).toEqual([1, 5])
    expect(said?.rings[0].payload.price).toBe(100)
  })

  test('counts from the other side for a drop', () => {
    const bars = candles([110, 105, 95, 90, 104, 99])
    const said = rehearse(level('below', 100), bars, ON)
    expect(said?.rings.map((ring) => ring.index)).toEqual([1, 4])
  })

  test('a wick counts, though the candle closed under it', () => {
    const bars = candles([90, 91, 92])
    bars[1].high = 101
    expect(rehearse(level('above', 100), bars, ON)?.rings).toHaveLength(1)
  })

  test('starting past the level is not news', () => {
    const bars = candles([110, 111, 112])
    expect(rehearse(level('above', 100), bars, ON)?.rings).toHaveLength(0)
  })

  test('the cooldown keeps it quiet, as it does live', () => {
    const bars = candles([90, 105, 95, 105, 95, 105])
    const graph = level('above', 100)
    expect(rehearse(graph, bars, ON)?.rings).toHaveLength(3)
    const slow = { ...graph, cooldown: 3 * 3600 }
    expect(rehearse(slow, bars, ON)?.rings).toHaveLength(2)
  })
})

describe('a line somebody drew', () => {
  const HOUR = barMs('1h')
  const line = (from: number, to: number) =>
    buildLineAlertGraph(
      {
        drawingId: 'd',
        drawing: 'line',
        lines: [
          {
            points: [
              { ts: START, price: from },
              { ts: START + 10 * HOUR, price: to },
            ],
          },
        ],
      },
      CHANNELS,
    )

  test('counts from both sides', () => {
    const bars = candles([90, 95, 105, 110, 95])
    const said = rehearse(line(100, 100), bars, ON)
    expect(said?.rings.map((ring) => ring.index)).toEqual([1, 3])
  })

  test('a line that rises is met where it is by then', () => {
    // The price stands still at 104.5, the line gets there from 100.
    const flat = Array.from({ length: 9 }, () => 104.5)
    const said = rehearse(line(100, 110), candles(flat), ON)
    expect(said?.rings).toHaveLength(1)
    expect(said?.rings[0].index).toBe(4)
    expect(said?.rings[0].payload.price).toBeCloseTo(104.5, 6)
  })

  test('sends a test that it lets through itself', () => {
    const [event] = line(100, 110).steps
    const sent = testPayload(event, ON.pair, ON.market)
    expect(matchesEventFilter(event, sent)).toBe(true)
  })
})

describe('a move', () => {
  test('is measured across its window and rings once on the way in', () => {
    const flat = Array.from({ length: 30 }, () => 100)
    const bars = candles([...flat, 103, 106, 107, 107])
    const said = rehearse(move('up', 5), bars, ON)
    expect(said?.rings).toHaveLength(1)
    const [ring] = said!.rings
    expect(ring.payload.price).toBeCloseTo(105, 6)
    expect(ring.index - ring.from).toBe(24)
  })

  test('knows which way', () => {
    const flat = Array.from({ length: 30 }, () => 100)
    const bars = candles([...flat, 94, 94])
    expect(rehearse(move('up', 5), bars, ON)?.rings).toHaveLength(0)
    expect(rehearse(move('down', 5), bars, ON)?.rings).toHaveLength(1)
    expect(rehearse(move('either', 5), bars, ON)?.rings).toHaveLength(1)
  })

  test('without candles from before the window there is nothing to say', () => {
    const bars = candles([100, 120, 140])
    expect(rehearse(move('up', 5), bars, ON)?.rings).toHaveLength(0)
  })

  test('a short window is counted over a day, a long one over a week', () => {
    expect(rehearsalPlan(move('up', 5, '5m').steps)).toMatchObject({
      timeframe: '1m',
      bars: 1440,
    })
    expect(rehearsalPlan(move('up', 5, '1h').steps)).toMatchObject({
      timeframe: '5m',
      bars: 2016,
      before: 13,
    })
  })
})

describe('a flow', () => {
  const flow = (condition: NotificationStepDSL, way = 'pass') => ({
    steps: [
      step('event', 'candle-close', { timeframe: '1h' }),
      condition,
      step('toast', 'local-toast'),
    ],
    edges: [
      { id: 'a', source: 'event', target: condition.id },
      {
        id: 'b',
        source: condition.id,
        sourceHandle: way,
        target: 'toast',
      },
    ],
  })

  test('its conditions decide', () => {
    const bars = candles([100, 104, 105, 101])
    const big = step('big', 'percent-change', {
      percent: 3,
      direction: 'either',
    })
    expect(rehearse(flow(big), bars, ON)?.rings.map((r) => r.index)).toEqual([
      0, 2,
    ])
    expect(
      rehearse(flow(big, 'fail'), bars, ON)?.rings.map((r) => r.index),
    ).toEqual([1])
  })

  test('hours are those of the candle, not of the moment it is replayed', () => {
    const bars = candles(Array.from({ length: 25 }, (_, i) => 100 + i))
    const awake = step('awake', 'time-window', { startHour: 13, endHour: 21 })
    const said = rehearse(flow(awake), bars, ON)
    // The first one of the day closes at 01:00.
    expect(said?.rings.map((ring) => ring.index)).toEqual([
      12, 13, 14, 15, 16, 17, 18, 19,
    ])
  })

  test('an order of yours is not in the candles', () => {
    expect(
      rehearse(
        { steps: [step('fill', 'order-executed')], edges: [] },
        candles([1, 2]),
        ON,
      ),
    ).toBeNull()
  })
})

test('a test event gets past the step it is made for', () => {
  const { steps } = move('down', 5)
  const event = testPayload(steps[0], ON.pair, ON.market, 100)
  expect(event.data).toEqual({ window: '24h', percentChange: -5 })
})
