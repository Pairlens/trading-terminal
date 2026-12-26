// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { ideaLabels, ideaNews, ideaSentence } from '../idea-words'
import { IDEA_LIFE_MS } from '../memory'
import type { Idea } from '../memory'
import i18n from '@/lib/i18n'

const t = i18n.getFixedT('en')

const idea = (extra: Partial<Idea> = {}): Idea => ({
  ref: 'spot:bitget:SOL-USDT',
  symbol: 'SOL',
  side: 'long',
  startsAt: { price: 63, when: 'above' },
  wrongAt: 56,
  timeframe: '4h',
  until: IDEA_LIFE_MS,
  tell: true,
  ...extra,
})

const SHORT = idea({
  side: 'short',
  startsAt: { price: 57, when: 'below' },
  wrongAt: 60,
})

test('an idea in one sentence', () => {
  expect(ideaSentence(t, idea())).toBe('Long above 63, wrong below 56')
  expect(ideaSentence(t, SHORT)).toBe('Short below 57, wrong above 60')
  expect(ideaSentence(t, idea({ startsAt: null }))).toBe('Long, wrong below 56')
  expect(ideaLabels(t, idea({ startsAt: null }))).toEqual({
    start: null,
    wrong: 'Wrong below',
  })
})

describe('what the price did', () => {
  test('it turned on: the side the price went, and what is still wrong', () => {
    const { title, more } = ideaNews(t, {
      idea: idea(),
      state: 'on',
      turned: { at: 1, close: 63.4 },
    })
    expect(title).toBe('SOL closed above 63.')
    expect(more).toContain('go long')
    expect(more).toContain('56')
  })

  test('it was wrong: the price that says so, not the one it waited for', () => {
    const { title, more } = ideaNews(t, {
      idea: SHORT,
      state: 'wrong',
      turned: { at: 1, close: 61.2 },
    })
    expect(title).toBe('SOL closed above 60.')
    expect(more).toContain('Short below 57, wrong above 60')
    expect(more).toContain('61.2')
  })
})
