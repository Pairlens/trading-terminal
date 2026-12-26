// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'

import { liveCredential } from '../live-credential'
import type { ExchangeCredential } from '@/stores/credentials-store'

const key = (id: string, market: string, mode: 'paper' | 'live') =>
  ({ id, market, mode, label: id, createdAt: 0 }) as ExchangeCredential

test('a practice key never opens the door to real money', () => {
  const paper = key('demo', 'okx', 'paper')
  expect(liveCredential([paper], 'okx')).toBeUndefined()
  // Nor is it the one named when both are there, whatever the order.
  const live = key('real', 'okx', 'live')
  expect(liveCredential([paper, live], 'okx')).toBe(live)
  expect(liveCredential([live], 'kraken')).toBeUndefined()
})
