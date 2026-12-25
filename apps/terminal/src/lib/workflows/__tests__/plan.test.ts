// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { readPlan } from '../plan'
import { spanMark, stepNumber } from '../step-text'
import type { PlanInput } from '../plan'
import {
  WORKFLOW_TEMPLATES,
  workflowTemplateGraph,
} from '@/components/workflows/workflow-templates'

const step = (
  id: string,
  type: string,
  data: Record<string, unknown> = {},
) => ({
  id,
  type,
  data,
})
const TRIGGER = step('ticket', 'trigger')
const tp = (id: string, triggerValue: number, sizePercent = 100) =>
  step(id, 'take-profit', { triggerMode: 'percent', triggerValue, sizePercent })
const sl = (id: string, triggerValue: number, sizePercent = 100) =>
  step(id, 'stop-loss', { triggerMode: 'percent', triggerValue, sizePercent })
const wait = (id: string, duration: number, unit = 'minutes') =>
  step(id, 'wait', { duration, unit })
const market = (id: string, side = 'opposite', size = 100) =>
  step(id, 'market-order', { side, sizeMode: 'percent', size })
const limit = (id: string, data: Record<string, unknown>) =>
  step(id, 'limit-order', {
    side: 'inherit',
    sizeMode: 'percent',
    size: 50,
    priceMode: 'offset-percent',
    priceValue: -1,
    ...data,
  })

/** The market order that opens the trade. */
const IN = market('in', 'inherit')

/** Everything hangs off that order, unless the edges say otherwise. */
const plan = (
  steps: Array<ReturnType<typeof step>>,
  edges?: Array<[string, string, string?]>,
  over: Partial<PlanInput> = {},
) =>
  readPlan({
    steps: [TRIGGER, IN, ...steps],
    edges: [
      ['ticket', 'in'] as [string, string, string?],
      ...(edges ??
        steps.map((one): [string, string, string?] => ['in', one.id])),
    ].map(([source, target, sourceHandle]) => ({
      source,
      target,
      sourceHandle,
    })),
    side: 'buy',
    entry: 1000,
    value: 5000,
    ...over,
  })

/** The same, with only what is listed hanging off the ticket. */
const bare = (
  steps: Array<ReturnType<typeof step>>,
  edges?: Array<[string, string, string?]>,
  over: Partial<PlanInput> = {},
) =>
  readPlan({
    steps: [TRIGGER, ...steps],
    edges: (
      edges ?? steps.map((one): [string, string, string?] => ['ticket', one.id])
    ).map(([source, target, sourceHandle]) => ({
      source,
      target,
      sourceHandle,
    })),
    side: 'buy',
    entry: 1000,
    value: 5000,
    ...over,
  })

const template = (id: string) => {
  const found = WORKFLOW_TEMPLATES.find((one) => one.id === id)
  if (!found) throw new Error(id)
  return readPlan({
    ...workflowTemplateGraph(found),
    side: 'buy',
    entry: 1000,
    value: 5000,
  })
}

describe('what a plan comes to', () => {
  test('a bracket: five percent up against three down', () => {
    const read = template('bracket')
    expect(read.gain).toBeCloseTo(250)
    expect(read.loss).toBeCloseTo(-150)
    expect(read.ratio).toBeCloseTo(5 / 3)
    expect(read.warning).toBeNull()
    expect(read.levels.map((level) => Math.round(level.price))).toEqual([
      970, 1050,
    ])
  })

  test('exits count nearest first, and never more than is held', () => {
    const read = plan([tp('far', 10, 100), tp('near', 2, 50)])
    expect(read.gain).toBeCloseTo(5000 * (0.5 * 0.02 + 0.5 * 0.1))
  })

  test('a sell is closed by buying: it wins below and loses above', () => {
    const read = plan([tp('a', 5), sl('b', 3)], undefined, { side: 'sell' })
    expect(read.levels.map((level) => [level.move, level.act])).toEqual([
      [-5, 'buy'],
      [3, 'buy'],
    ])
    expect(read.gain).toBeCloseTo(250)
    expect(read.loss).toBeCloseTo(-150)
  })

  test('a fixed price is read against the fill', () => {
    const read = plan([
      step('a', 'take-profit', {
        triggerMode: 'absolute',
        triggerValue: 1100,
        sizePercent: 100,
      }),
    ])
    expect(read.levels[0].move).toBeCloseTo(10)
    expect(read.levels[0].edit.unit).toBe('price')
  })

  test('a price from another market stays off the chart', () => {
    const read = plan([
      step('a', 'take-profit', {
        triggerMode: 'absolute',
        triggerValue: 90_000,
        sizePercent: 100,
      }),
    ])
    expect(read.levels).toEqual([])
    expect(read.loose).toEqual(['a'])
    expect(read.gain).toBeNull()
  })

  test('a ladder buys nothing at first, and its average is only its own', () => {
    const read = template('ladder-entry')
    expect(read.opening).toBeNull()
    // Half the money at each: 2,500 buys more at 975 than at 990.
    expect(read.average).toBeCloseTo(5000 / (2500 / 990 + 2500 / 975))
    expect(read.levels.every((level) => level.kind === 'add')).toBe(true)
  })

  test('the average counts what the market order bought', () => {
    const read = plan([limit('a', { priceValue: -2 })])
    expect(read.average).toBeCloseTo(7500 / (5000 / 1000 + 2500 / 980))
  })

  test('an exit closes what the order before it bought, not the ticket', () => {
    const read = bare(
      [market('half', 'inherit', 50), sl('stop', 4)],
      [
        ['ticket', 'half'],
        ['half', 'stop'],
      ],
    )
    expect(read.opening).toEqual({ stepId: 'half', side: 'buy', share: 0.5 })
    expect(read.levels[0].share).toBeCloseTo(0.5)
    expect(read.loss).toBeCloseTo(-100)
    expect(read.warning).toBeNull()
  })

  test('each exit takes from its own order', () => {
    const read = bare(
      [
        market('a', 'inherit', 50),
        market('b', 'inherit', 50),
        tp('a1', 2),
        tp('a2', 4),
        tp('b1', 10),
      ],
      [
        ['ticket', 'a'],
        ['ticket', 'b'],
        ['a', 'a1'],
        ['a', 'a2'],
        ['b', 'b1'],
      ],
    )
    // The second exit of the first order finds nothing left to close.
    expect(read.gain).toBeCloseTo(2500 * 0.02 + 2500 * 0.1)
  })

  test('an exit follows the side that opened, not the ticket', () => {
    const read = bare(
      [market('a', 'buy'), sl('stop', 3)],
      [
        ['ticket', 'a'],
        ['a', 'stop'],
      ],
      { side: 'sell' },
    )
    expect(read.opening?.side).toBe('buy')
    expect(read.levels.map((level) => [level.move, level.act])).toEqual([
      [-3, 'sell'],
    ])
    expect(read.loss).toBeCloseTo(-150)
  })

  test('an order pinned against what is open closes it', () => {
    const read = plan([limit('a', { side: 'sell', size: 100, priceValue: 4 })])
    expect(read.levels[0].kind).toBe('profit')
    expect(read.levels[0].closes?.stepId).toBe('in')
    expect(read.gain).toBeCloseTo(200)
  })

  test('an exit after an exit still takes its part of what was bought', () => {
    const read = plan(
      [market('half', 'opposite', 50), sl('stop', 4)],
      [
        ['in', 'half'],
        ['half', 'stop'],
      ],
    )
    expect(read.levels[0].share).toBe(1)
  })

  test('an exit behind a check is drawn but not counted on', () => {
    const read = plan(
      [
        step('c', 'condition', { conditionType: 'price-above', value: 1010 }),
        tp('a', 5),
      ],
      [
        ['in', 'c'],
        ['c', 'a', 'pass'],
      ],
    )
    expect(read.levels.map((level) => level.kind)).toEqual(['check', 'profit'])
    expect(read.gain).toBeNull()
  })

  test('a selling limit above the fill is a win', () => {
    const read = plan([limit('a', { side: 'opposite', priceValue: 4 })])
    expect(read.levels[0].kind).toBe('profit')
    expect(read.gain).toBeCloseTo(100)
  })

  test('a limit order hands nothing on: the stop is for the market order', () => {
    const read = plan(
      [limit('a', {}), sl('stop', 3)],
      [
        ['in', 'a'],
        ['a', 'stop'],
      ],
    )
    expect(read.levels[1].closes?.stepId).toBe('in')
    expect(read.levels[1].share).toBe(1)
    expect(read.loss).toBeCloseTo(-150)
  })

  test('an exit after a late entry has no price yet', () => {
    const read = bare(
      [wait('w', 5), market('in', 'inherit'), sl('stop', 3)],
      [
        ['ticket', 'w'],
        ['w', 'in'],
        ['in', 'stop'],
      ],
    )
    expect(read.opening).toBeNull()
    expect(read.levels).toEqual([])
    expect(read.loose).toEqual(['w', 'in', 'stop'])
  })

  test('steps nothing leads to do not count', () => {
    expect(plan([tp('a', 5)], []).levels).toEqual([])
  })

  test('a circle does not hang it', () => {
    const read = plan(
      [tp('a', 5), wait('b', 1), wait('c', 1)],
      [
        ['in', 'a'],
        ['in', 'b'],
        ['b', 'c'],
        ['c', 'b'],
      ],
    )
    expect(read.levels).toHaveLength(1)
  })
})

describe('when nothing was bought', () => {
  test('exits straight off the ticket close nothing', () => {
    const read = bare([tp('a', 5), sl('b', 3)])
    expect(read.missing).toEqual(['a', 'b'])
    expect(read.warning).toEqual({ kind: 'entry' })
    expect(read.gain).toBeNull()
    expect(read.loss).toBeNull()
    // Still drawn, where it would act once something is bought.
    expect(read.levels.map((level) => level.move)).toEqual([5, -3])
  })

  test('a limit order is not enough: it may not have filled', () => {
    const read = bare(
      [limit('a', { size: 100 }), sl('stop', 3)],
      [
        ['ticket', 'a'],
        ['a', 'stop'],
      ],
    )
    expect(read.missing).toEqual(['stop'])
    expect(read.warning).toEqual({ kind: 'entry' })
  })

  test('an order the other way round has nothing to close either', () => {
    const read = bare(
      [wait('w', 15), market('out')],
      [
        ['ticket', 'w'],
        ['w', 'out'],
      ],
    )
    expect(read.missing).toEqual(['out'])
    expect(read.stall).toBeNull()
  })

  test('a plan that only waits has nothing to protect', () => {
    expect(bare([wait('w', 15)]).warning).toBeNull()
  })
})

describe('when it goes wrong', () => {
  test('nothing closes it', () => {
    expect(plan([]).warning).toEqual({ kind: 'none' })
    expect(plan([tp('a', 5)]).warning).toEqual({ kind: 'none' })
  })
  test('a ladder keeps buying', () => {
    expect(template('ladder-entry').warning).toEqual({ kind: 'adds' })
  })
  test('an exit on a clock leaves it open until then', () => {
    const read = plan(
      [wait('w', 1, 'hours'), market('m')],
      [
        ['in', 'w'],
        ['w', 'm'],
      ],
    )
    expect(read.warning).toEqual({ kind: 'timed', after: 3_600_000 })
  })
  test('a stop for half of it', () => {
    expect(plan([sl('a', 3, 50)]).warning).toEqual({
      kind: 'partial',
      covered: 0.5,
    })
  })
  test('a stop for the order, while a ladder doubles it', () => {
    expect(plan([sl('a', 3), limit('b', { size: 100 })]).warning).toEqual({
      kind: 'partial',
      covered: 0.5,
    })
  })
  test('closed at once needs no stop', () => {
    expect(plan([market('m')]).warning).toBeNull()
  })
})

describe('time', () => {
  test('wait, look once, close', () => {
    const read = template('cut-if-stalls')
    expect(read.stall?.after).toBe(15 * 60_000)
    expect(read.stall?.level.move).toBeLessThan(0)
    expect(read.loose).toEqual([])
    expect(read.warning).toBeNull()
  })

  test('a plan with no price in it is a list of what happens', () => {
    const read = plan(
      [wait('w', 1, 'hours'), market('m')],
      [
        ['in', 'w'],
        ['w', 'm'],
      ],
    )
    expect(read.levels).toEqual([])
    expect(
      read.timeline.map((row) =>
        row.kind === 'wait' ? [row.after, row.stepId] : row.moment.stepId,
      ),
    ).toEqual([[3_600_000, 'w'], 'm'])
  })

  test('a percent limit after a wait has no price yet', () => {
    const read = plan(
      [wait('w', 5), limit('l', {})],
      [
        ['in', 'w'],
        ['w', 'l'],
      ],
    )
    expect(read.levels).toEqual([])
    expect(read.loose).toEqual(['w', 'l'])
  })
})

describe('step text', () => {
  test('numbers as they are read', () => {
    expect(stepNumber(tp('a', 5))).toBe('+5%')
    expect(stepNumber(sl('a', 3.5))).toBe('-3.5%')
    expect(stepNumber(wait('a', 15))).toBe('15m')
    expect(stepNumber(limit('a', {}))).toBe('-1%')
  })
  test('time in at most two units', () => {
    expect(spanMark(3_600_000)).toBe('1h')
    expect(spanMark(90_000)).toBe('1m 30s')
    expect(spanMark(5_400_000)).toBe('1h 30m')
  })
})
