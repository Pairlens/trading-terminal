// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test'

import { CORE_NOTIFICATION_STEPS } from '@pairlens/notification-engine/core-steps'
import { readSimpleAlert } from '@pairlens/notification-engine/simple-alerts'
import { registerStepTypes } from '@pairlens/notification-engine/step-registry'
import type { SimpleAlertSpec } from '@pairlens/notification-engine/simple-alerts'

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
const { useNotificationStore } = await import('../notification-store')
const store = () => useNotificationStore.getState()

const BTC = { pair: 'BTC-USDT', market: 'okx' }
const LEVEL: SimpleAlertSpec = {
  kind: 'price-level',
  direction: 'above',
  price: 50_000,
  channels: { toast: true, os: true, telegram: false },
}
const rule = (id: string) => store().rules.find((r) => r.id === id)!
const watched = (id: string) =>
  store()
    .bindings.filter((b) => b.ruleId === id)
    .map((b) => `${b.pair}@${b.market}`)

beforeAll(() => registerStepTypes(CORE_NOTIFICATION_STEPS))
beforeEach(() => {
  backing.clear()
  useNotificationStore.setState({
    rules: [],
    bindings: [],
    draft: null,
    activeRuleId: null,
    advancedRuleIds: [],
    loaded: true,
  })
})
afterAll(() => {
  if (previousStorage) globalThis.localStorage = previousStorage
})

describe('changing an alert', () => {
  test('keeps what was set up on the canvas', () => {
    const id = store().createSimpleAlert({ ...BTC, spec: LEVEL })
    const steps = rule(id).steps.map((step) =>
      step.type === 'os-notification'
        ? { ...step, data: { ...step.data, sound: false } }
        : step,
    )
    useNotificationStore.setState({ rules: [{ ...rule(id), steps }] })

    store().updateSimpleAlert(id, { ...LEVEL, price: 51_000 })

    const after = rule(id)
    expect(readSimpleAlert(after)).toMatchObject({ price: 51_000 })
    expect(after.steps.map((step) => step.id)).toEqual(
      steps.map((step) => step.id),
    )
    expect(
      after.steps.find((step) => step.type === 'os-notification')?.data.sound,
    ).toBe(false)
    // Its name says the number, so the name follows.
    expect(after.name).toContain('51,000')
  })

  test('moves to another pair and leaves the other ones alone', () => {
    const id = store().createSimpleAlert({ ...BTC, spec: LEVEL })
    store().addBinding(id, 'BTC-USDT', 'kraken')
    store().updateSimpleAlert(id, LEVEL, { pair: 'ETH-USDT', market: 'okx' })
    expect(watched(id)).toEqual(['ETH-USDT@okx', 'BTC-USDT@kraken'])
    expect(rule(id).name).toStartWith('ETH-USDT')
  })

  test('to a place it already watches does not watch it twice', () => {
    const id = store().createSimpleAlert({ ...BTC, spec: LEVEL })
    store().addBinding(id, 'BTC-USDT', 'kraken')
    store().updateSimpleAlert(id, LEVEL, { ...BTC, market: 'kraken' })
    expect(watched(id)).toEqual(['BTC-USDT@kraken'])
  })

  test('a name somebody gave it stays', () => {
    const id = store().createSimpleAlert({ ...BTC, spec: LEVEL })
    store().renameRule(id, 'Take profit')
    store().updateSimpleAlert(id, { ...LEVEL, price: 1 })
    expect(rule(id).name).toBe('Take profit')
  })
})

describe('a copy', () => {
  test('waits for the same thing, on the same pairs, with its own steps', () => {
    const id = store().createSimpleAlert({ ...BTC, spec: LEVEL })
    store().toggleRule(id)
    const copy = store().duplicateRule(id)!
    expect(watched(copy)).toEqual(watched(id))
    expect(rule(copy)).toMatchObject({
      name: rule(id).name,
      cooldown: rule(id).cooldown,
      enabled: false,
    })
    const ids = new Set(rule(id).steps.map((step) => step.id))
    expect(rule(copy).steps.some((step) => ids.has(step.id))).toBe(false)
    expect(readSimpleAlert(rule(copy))).toEqual(readSimpleAlert(rule(id)))
  })

  test('of a flow with a name says that it is one', () => {
    const id = store().createRule('Night watch')
    expect(rule(store().duplicateRule(id)!).name).toBe('Night watch (copy)')
  })
})

describe('opening', () => {
  test('an alert shows its sentence, a flow its canvas', () => {
    const alert = store().createSimpleAlert({ ...BTC, spec: LEVEL })
    const flow = store().createRule('Flow')
    store().openRule(flow)
    expect(store().draft?.ruleId).toBe(flow)
    store().openRule(alert)
    expect(store().activeRuleId).toBe(alert)
    expect(store().draft).toBeNull()
  })

  test('an alert that was opened on the canvas stays there', () => {
    const alert = store().createSimpleAlert({ ...BTC, spec: LEVEL })
    store().openInBuilder(alert)
    store().openRule(alert)
    expect(store().draft?.ruleId).toBe(alert)
  })
})
