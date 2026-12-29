// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test'

import { CORE_NOTIFICATION_STEPS } from '@pairlens/notification-engine/core-steps'
import { levelPriceOf } from '@pairlens/notification-engine/line-touch'
import { readLineAlert } from '@pairlens/notification-engine/simple-alerts'
import { registerStepTypes } from '@pairlens/notification-engine/step-registry'
import { validateRule } from '@pairlens/notification-engine/validator'
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'
import type { Forgotten } from '../follow-alerts'

const backing = new Map<string, string>()
const previousStorage = globalThis.localStorage as Storage | undefined
globalThis.localStorage = {
  getItem: (k: string) => backing.get(k) ?? null,
  setItem: (k: string, v: string) => void backing.set(k, String(v)),
  removeItem: (k: string) => void backing.delete(k),
  clear: () => backing.clear(),
  key: (i: number) => [...backing.keys()][i] ?? null,
  get length() {
    return backing.size
  },
}
const { useNotificationStore } = await import('@/stores/notification-store')
const { followDrawings, followLines } = await import('../follow-alerts')
const { watchedOf } = await import('../watched')

const store = () => useNotificationStore.getState()
const TIME = { bars: [], step: 60_000, isLog: false }

const level = (id: string, price: number, label?: string) =>
  ({
    id,
    type: 'hline',
    price,
    color: '#e4b754',
    lineWidth: 2,
    visible: true,
    ...(label && { label }),
  }) as DrawingObject

const arm = (drawing: DrawingObject) =>
  store().createLineAlert({
    pair: 'BTC-USDT',
    market: 'okx',
    line: watchedOf(drawing, TIME)!,
  })
const priceOf = (ruleId: string) => {
  const rule = store().rules.find(({ id }) => id === ruleId)
  const line = rule && readLineAlert(rule)
  return line ? levelPriceOf(line) : null
}

beforeAll(() => registerStepTypes(CORE_NOTIFICATION_STEPS))
beforeEach(() => {
  backing.clear()
  useNotificationStore.setState({ rules: [], bindings: [], draft: null })
})
afterAll(() => {
  if (previousStorage) globalThis.localStorage = previousStorage
})

test('an alert on a line is a whole one, armed on its pair', () => {
  const id = arm(level('a', 100))
  const [rule] = store().rules
  expect(validateRule(rule).valid).toBe(true)
  expect(rule.name).toBe('BTC-USDT = 100')
  expect(store().getBindingsForRule(id)).toMatchObject([
    { pair: 'BTC-USDT', market: 'okx', enabled: true },
  ])
})

test('it goes along when the line is moved, and nothing is written when not', () => {
  const id = arm(level('a', 100))
  const before = store().rules
  followDrawings([level('a', 100)], [level('a', 100)], TIME, new Map())
  expect(store().rules).toBe(before)

  followDrawings([level('a', 100)], [level('a', 120)], TIME, new Map())
  expect(priceOf(id)).toBe(120)
  expect(store().rules[0].name).toBe('BTC-USDT = 120')
})

test('a name of the line is the name of the alert, unless somebody chose one', () => {
  const id = arm(level('a', 100))
  followLines([level('a', 100, 'Morning high')], TIME)
  expect(store().rules[0].name).toBe('BTC-USDT: Morning high')
  store().renameRule(id, 'Sell here')
  followLines([level('a', 90, 'Morning high')], TIME)
  expect(store().rules[0].name).toBe('Sell here')
  expect(priceOf(id)).toBe(90)
})

test('it leaves with the line and comes back with it', () => {
  const id = arm(level('a', 100))
  const other = arm(level('b', 50))
  const forgotten: Forgotten = new Map()
  const all = [level('a', 100), level('b', 50)]

  followDrawings(all, [level('b', 50)], TIME, forgotten)
  expect(store().rules.map((rule) => rule.id)).toEqual([other])
  expect(store().bindings).toHaveLength(1)

  // Undo, and it was somewhere else before that.
  followDrawings([level('b', 50)], [level('a', 101), all[1]], TIME, forgotten)
  expect(priceOf(id)).toBe(101)
  expect(store().bindings).toHaveLength(2)
  expect(forgotten.size).toBe(0)
})

test('a flow with more in it stays, and says that its line is gone', () => {
  arm(level('a', 100))
  const [rule] = store().rules
  const event = rule.steps[0]
  const flow = {
    ...rule,
    steps: [
      ...rule.steps,
      {
        id: 'w',
        type: 'time-window',
        position: { x: 0, y: 0 },
        data: { startHour: 9, endHour: 17 },
      },
    ],
    edges: [...rule.edges, { id: 'x', source: event.id, target: 'w' }],
  }
  useNotificationStore.setState({ rules: [flow] })

  const forgotten: Forgotten = new Map()
  followDrawings([level('a', 100)], [], TIME, forgotten)
  expect(store().rules).toHaveLength(1)
  expect(validateRule(store().rules[0]).valid).toBe(false)

  followDrawings([], [level('a', 100)], TIME, forgotten)
  expect(store().rules).toHaveLength(1)
  expect(validateRule(store().rules[0]).valid).toBe(true)
})

test('a flow that is open on the canvas gets the new line too', () => {
  const id = arm(level('a', 100))
  store().startEditing(id)
  followLines([level('a', 130)], TIME)
  expect(store().pendingCount()).toBe(0)
  store().commitDraft()
  expect(priceOf(id)).toBe(130)
})
