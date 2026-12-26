// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  answererOf,
  lastAnswerer,
  takeovers,
  wasDeclined,
} from '../answered-by'
import type { UIMessage } from 'ai'
import type { AiChoice } from '../ai-choice'
import type { AnsweredBy } from '../answered-by'

const opus: AnsweredBy = { provider: 'a', model: 'opus', name: 'Opus' }
const sol: AnsweredBy = { provider: 'o', model: 'sol', name: 'Sol' }

const asks = (id: string): UIMessage => ({ id, role: 'user', parts: [] })
const answers = (id: string, ai?: AnsweredBy): UIMessage => ({
  id,
  role: 'assistant',
  parts: [],
  ...(ai ? { metadata: { ai } } : {}),
})

const lines = (messages: Array<UIMessage>, now: AnsweredBy | null) =>
  [...takeovers(messages, now)].map(([id, by]) => `${id}:${by.name}`)

describe('takeovers', () => {
  test('says nothing while the same one answers', () => {
    expect(lines([asks('1'), answers('2', opus), asks('3')], opus)).toEqual([])
  })

  test('one line, at the question somebody else answers', () => {
    const thread = [asks('1'), answers('2', opus), asks('3'), answers('4', sol)]
    expect(lines(thread, sol)).toEqual(['3:Sol'])
    // Whoever is picked now has not answered anything yet.
    expect(lines(thread, opus)).toEqual(['3:Sol'])
  })

  test('a question on its way already belongs to the new one', () => {
    expect(lines([asks('1'), answers('2', opus), asks('3')], sol)).toEqual([
      '3:Sol',
    ])
  })

  test('answers from before this was recorded are passed over', () => {
    expect(
      lines([asks('1'), answers('2'), asks('3'), answers('4', sol)], sol),
    ).toEqual([])
    expect(lastAnswerer([answers('2', opus), answers('4')])).toEqual(opus)
  })
})

describe('answererOf', () => {
  const provider = {
    manifest: { id: 'a', name: 'Anthropic' },
  } as unknown as AiChoice['provider']

  test('a model known only by its id is not called by it', () => {
    const model = { id: 'opus-5-6', name: 'opus-5-6' }
    expect(
      answererOf({ provider, model, effort: null, unlisted: true }).name,
    ).toBe('Anthropic')
    expect(answererOf({ provider, model, effort: null }).name).toBe('opus-5-6')
  })
})

describe('wasDeclined', () => {
  test('only when the run says so', () => {
    expect(wasDeclined(answers('1', opus))).toBe(false)
    expect(wasDeclined({ ...answers('1'), metadata: { declined: true } })).toBe(
      true,
    )
  })
})
