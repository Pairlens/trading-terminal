// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Whose profile is read, when a coin and a company can have the same letters. */
import { afterEach, expect, spyOn, test } from 'bun:test'

import { buildContextTools } from '../context-tools'
import type { CopilotToolDeps } from '../tool-deps'
import { api } from '@/lib/api'

const read = spyOn(api, 'getTickerOverview').mockResolvedValue({
  overview: null,
} as never)
afterEach(() => read.mockClear())

const ask = async (market: string, input: Record<string, unknown>) => {
  const { get_asset_overview: tool } = buildContextTools({
    getContextInfo: () => ({ market, pair: 'AAPL' }),
  } as unknown as CopilotToolDeps)
  await (
    tool as unknown as { execute: (a: unknown, b: unknown) => Promise<unknown> }
  ).execute(input, { toolCallId: 't', messages: [] })
  return read.mock.calls.at(-1)
}

test('letters that are only one of them are that one, on any chart', async () => {
  expect(await ask('alpaca', { symbol: 'BTC' })).toEqual(['BTC', 'crypto'])
  expect(await ask('okx', { symbol: 'NVDA' })).toEqual(['NVDA', 'stocks'])
})

test('letters that are both go by what is said, and by the chart after that', async () => {
  expect(await ask('okx', { symbol: 'CAT' })).toEqual(['CAT', 'crypto'])
  expect(await ask('alpaca', { symbol: 'CAT' })).toEqual(['CAT', 'stocks'])
  expect(await ask('alpaca', { symbol: 'CAT', assetClass: 'crypto' })).toEqual([
    'CAT',
    'crypto',
  ])
})
