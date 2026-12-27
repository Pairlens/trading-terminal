// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'

import { nameOf } from '../notification-activity'
import type { NotificationLogEntry } from '@/lib/notifications/notification-runtime'

const entry = (own: Partial<NotificationLogEntry>): NotificationLogEntry => ({
  id: 'one',
  ruleId: 'rule',
  ruleName: 'My breakout level',
  title: 'BTC-USDT above 48,000',
  body: 'BTC-USDT on OKX rose above 48,000, now 48,012',
  severity: 'info',
  timestamp: 0,
  channels: [],
  pair: 'BTC-USDT',
  ...own,
})

test('a name somebody gave is told', () => {
  expect(nameOf(entry({}))).toBe('My breakout level')
  expect(nameOf(entry({ pair: undefined }))).toBe('My breakout level')
})

test('a name we made up from the pair is not', () => {
  expect(nameOf(entry({ ruleName: 'BTC-USDT ≥ 48,000' }))).toBeNull()
})

test('a report does not say its title twice', () => {
  const title = 'IBM and Google lead research. IonQ leads the pure plays.'
  const report = { title, ruleName: title, pair: undefined }
  expect(nameOf(entry({ ...report, body: 'Your report is ready' }))).toBeNull()
  expect(nameOf(entry({ ...report, title: 'Report', body: title }))).toBeNull()
})
