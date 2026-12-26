// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  buildSimpleAlertGraph,
  simpleAlertName,
} from '@pairlens/notification-engine/simple-alerts'
import { ruleTitle, sayAlert } from '../say-alert'
import { alertStepSummary, moveText, timeframeMark } from '../step-text'
import type { SimpleAlertSpec } from '@pairlens/notification-engine/simple-alerts'
import i18n from '@/lib/i18n'

const t = i18n.getFixedT('en')
const channels = { toast: true, os: false, telegram: false }
const LEVEL: SimpleAlertSpec = {
  kind: 'price-level',
  direction: 'above',
  price: 50_000,
  channels,
}
const MOVE: SimpleAlertSpec = {
  kind: 'percent-move',
  direction: 'either',
  percent: 3,
  window: '1h',
  channels,
}
const ruleOf = (spec: SimpleAlertSpec, name: string) => ({
  version: 1 as const,
  id: 'r',
  name,
  ...buildSimpleAlertGraph(spec),
  createdAt: 0,
  updatedAt: 0,
})

test('an alert in a few words', () => {
  expect(sayAlert(t, LEVEL)).toBe('Rises above 50,000')
  expect(sayAlert(t, MOVE)).toBe('Moves 3% within 1h')
  expect(sayAlert(t, { ...MOVE, direction: 'down' })).toBe('Loses 3% within 1h')
})

test('is called by what it waits for, until somebody names it', () => {
  const ours = ruleOf(LEVEL, simpleAlertName(LEVEL, 'BTC-USDT'))
  expect(ruleTitle(t, ours, ['ETH-USDT', 'BTC-USDT'])).toEqual({
    text: 'Rises above 50,000',
    pair: 'BTC-USDT',
  })
  expect(ruleTitle(t, ruleOf(LEVEL, 'Take profit'), ['BTC-USDT'])).toEqual({
    text: 'Take profit',
  })
})

describe('a step on one line', () => {
  test.each([
    ['price-alert', { direction: 'below', price: 1234.5 }, 'Below 1,234.5'],
    [
      'percent-move',
      { percent: 5, direction: 'either', window: '24h' },
      '±5%, 24H',
    ],
    ['percent-change', { percent: 2, direction: 'down' }, '-2%'],
    ['order-executed', { side: 'buy', status: 'any' }, 'Buy, Any fill'],
    ['indicator-alert', { timeframe: '4h', condition: 'cross' }, '4H, cross'],
    ['time-window', { startHour: 9, endHour: 21 }, '09:00 - 21:00 UTC'],
    ['webhook', { method: 'GET', url: 'https://a.b' }, 'GET https://a.b'],
    ['os-notification', { sound: true }, ''],
    ['something-of-a-plugin', {}, ''],
  ])('%s', (type, data, text) => {
    expect(alertStepSummary(t, { type, data })).toBe(text)
  })

  test('minutes and months stay apart', () => {
    expect(['1m', '1h', '1d', '1M'].map(timeframeMark)).toEqual([
      '1m',
      '1H',
      '1D',
      '1M',
    ])
    expect(moveText(1.005, 'up')).toBe('+1%')
  })
})
