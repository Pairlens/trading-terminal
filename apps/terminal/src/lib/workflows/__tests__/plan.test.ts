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
const TRIGGER = step('in', 'trigger')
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

/** Everything hangs off the order, unless the edges say otherwise. */
const plan = (
  steps: Array<ReturnType<typeof step>>,
  edges?: Array<[string, string, string?]>,
  over: Partial<PlanInput> = {},
) =>
  readPlan({
    steps: [TRIGGER, ...steps],
    edges: (
      edges ?? steps.map((one): [string, string, string?] => ['in', one.id])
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
      1050, 970,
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

  test('the average entry once a ladder has filled', () => {
    const read = template('ladder-entry')
    expect(read.average).toBeCloseTo((1000 + 0.5 * 990 + 0.5 * 975) / 2)
    expect(read.levels.every((level) => level.kind === 'add')).toBe(true)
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
