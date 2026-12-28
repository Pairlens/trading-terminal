// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Only drawings that fit the question, and only with something to draw. */
import { describe, expect, test } from 'bun:test'

import { RECIPES } from '../ask'
import { IN_AN_ANSWER, SHAPES, drawable } from '../shapes'
import { askOf, coin, company, wave } from './fixtures'
import type { AskQuestion, ResearchAsk } from '../ask'
import type { Evidence } from '../evidence'
import type { BlockKind } from '../report'

const evidence: Evidence = {
  name: 'x',
  facts: [],
  news: [],
  charts: [{ pair: 'X-USDT', frame: '1d', candles: wave(120, 50, 70) }],
}
const every = [...new Set(Object.values(SHAPES).flat())]
const of = (
  about: ResearchAsk['about'],
  question: AskQuestion = 'own',
  found: Evidence = evidence,
) => drawable(every, askOf({ about, question }), found)

const topic: ResearchAsk['about'] = { kind: 'topic', words: 'fusion' }

describe('which drawings are on offer', () => {
  test('every question has some, and none of them twice', () => {
    for (const question of Object.keys(RECIPES) as Array<AskQuestion>) {
      const kinds = SHAPES[question]
      expect(kinds.length).toBeGreaterThan(1)
      expect(new Set(kinds).size).toBe(kinds.length)
    }
    expect(new Set(IN_AN_ANSWER).size).toBe(IN_AN_ANSWER.length)
  })

  test('without days there is nothing to count', () => {
    const none = of({ kind: 'one', ...coin('SOL') }, 'own', {
      ...evidence,
      charts: [],
    })
    const counted: Array<BlockKind> = [
      'chart',
      'line',
      'months',
      'falls',
      'after',
      'swings',
      'profile',
    ]
    for (const kind of counted) expect(none).not.toContain(kind)
    expect(none).toContain('series')
  })

  test('nobody asks what is left of the sales of a bitcoin', () => {
    expect(of({ kind: 'one', ...coin('BTC') })).not.toContain('bridge')
    expect(of({ kind: 'one', ...company('NVDA') })).toContain('bridge')
  })

  test('a subject is compared only when it is about companies', () => {
    expect(of(topic, 'explain')).not.toContain('versus')
    expect(of(topic, 'companies')).toContain('versus')
    expect(
      of({
        kind: 'one',
        ref: { cls: 'dex', market: 'jupiter', id: 'abc-USDC' },
        name: 'WIF',
      }),
    ).not.toContain('matrix')
  })
})
