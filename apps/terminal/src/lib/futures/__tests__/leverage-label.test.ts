// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'
import { leverageLabel } from '../leverage-label'
import type { TFunction } from 'i18next'

const t = ((key: string, values?: { venue: string }) =>
  [key.split('.').at(-1), values?.venue].filter(Boolean).join(' ')) as TFunction

test('the ticket promises 1x only where an order without a pick is 1x', () => {
  expect(leverageLabel(t, 5, 'Binance Futures')).toBe('5x')
  expect(leverageLabel(t, 1, 'Binance Futures')).toBe('1x')
  expect(leverageLabel(t, null, 'Binance Futures')).toBe(
    'leverageAsSet Binance Futures',
  )
  expect(leverageLabel(t, null, 'KuCoin Futures', true)).toBe('leverageOnOrder')
})
