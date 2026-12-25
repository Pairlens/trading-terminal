// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, expect, test } from 'bun:test'

import { api } from '../api'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

// The server answers `{ coins, updatedAt }`. Read as a bare array, it left the
// assistant's top coins tool with nothing to list.
test('top coins come out of their envelope', async () => {
  const coin = { symbol: 'btc', name: 'Bitcoin', rank: 1 }
  globalThis.fetch = (() =>
    Promise.resolve(
      Response.json({ coins: [coin], updatedAt: '2026-12-25T00:00:00Z' }),
    )) as unknown as typeof fetch
  expect(await api.getTopCoins()).toEqual([coin] as never)
})
