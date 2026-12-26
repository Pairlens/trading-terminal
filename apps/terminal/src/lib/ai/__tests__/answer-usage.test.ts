// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  dollars,
  readAnswerUsage,
  shortCount,
  withRequest,
} from '../answer-usage'
import type { AiChoice } from '../ai-choice'
import type { AnswerUsage } from '../answer-usage'
import type { LanguageModelUsage, UIMessage } from 'ai'

const choice = (costOf?: AiChoice['provider']['costOf']): AiChoice => ({
  provider: { manifest: {}, costOf } as unknown as AiChoice['provider'],
  model: { id: 'm' } as AiChoice['model'],
  effort: undefined,
})

const took = (input: number, output: number, cached = 0): LanguageModelUsage =>
  ({
    inputTokens: input,
    outputTokens: output,
    inputTokenDetails: { cacheReadTokens: cached },
  }) as LanguageModelUsage

const cents = choice(() => ({ usd: 0.01, estimated: false }))

describe('adding up an answer', () => {
  test('every request counts', () => {
    let used: AnswerUsage | null = null
    used = withRequest(used, took(1000, 10), cents)
    used = withRequest(used, took(1200, 40, 1000), cents)
    expect(used).toEqual({
      requests: 2,
      read: 2200,
      cached: 1000,
      written: 50,
      usd: 0.02,
      estimated: false,
    })
  })

  test('one request without a price and there is no amount, whichever it was', () => {
    const free = choice()
    const first = withRequest(null, took(10, 1), free)
    expect(first?.usd).toBeNull()
    expect(withRequest(first, took(10, 1), cents)?.usd).toBeNull()
    const last = withRequest(null, took(10, 1), cents)
    expect(withRequest(last, took(10, 1), free)?.usd).toBeNull()
  })

  test('one estimated part makes the sum an estimate', () => {
    const guess = choice(() => ({ usd: 0.02, estimated: true }))
    const used = withRequest(null, took(10, 1), guess)
    expect(withRequest(used, took(10, 1), cents)?.estimated).toBe(true)
  })

  test('a server that counts nothing says nothing', () => {
    const silent = {
      inputTokens: undefined,
      outputTokens: undefined,
      inputTokenDetails: {},
    } as LanguageModelUsage
    expect(withRequest(null, silent, cents)).toBeNull()
  })
})

describe('reading it back', () => {
  const read = (usage: unknown) =>
    readAnswerUsage({
      id: 'a',
      role: 'assistant',
      parts: [],
      metadata: { usage },
    })

  test('as it was written', () => {
    const used = withRequest(null, took(1000, 10, 900), cents)
    expect(read(used)).toEqual(used)
  })

  test('nothing, or something broken, is no figure', () => {
    for (const usage of [undefined, null, {}, 'x', { read: 'NaN' }])
      expect(read(usage)).toBeNull()
    expect(read({ read: 5, usd: '1' })?.usd).toBeNull()
    expect(readAnswerUsage(undefined)).toBeNull()
  })
})

test('small amounts are never shown as free', () => {
  expect(dollars(0, 'en')).toBe('$0.00')
  expect(dollars(0.0002, 'en')).toBe('< $0.001')
  expect(dollars(0.0042, 'en')).toBe('$0.004')
  expect(dollars(0.04, 'en')).toBe('$0.04')
  expect(dollars(1.234, 'en')).toBe('$1.23')
  expect(shortCount(950, 'en')).toBe('950')
  expect(shortCount(12_345, 'en')).toBe('12K')
})
