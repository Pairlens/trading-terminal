// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { INSTRUMENT_CLASSES } from '@pairlens/shared/market-ref'

import en from '../../../locales/en/translation.json'
import {
  RECIPES,
  askKey,
  isWholeQuestion,
  partsOf,
  questionsFor,
  readsPricesOnly,
} from '../ask'
import { depthOf } from '../depth'
import { askOf, coin, company } from './fixtures'
import type { AskAbout, AskQuestion } from '../ask'

type Words = Record<
  'title' | 'pick' | 'note' | 'gets' | 'part',
  Record<string, string>
>

const abouts: Array<AskAbout> = [
  // One of each kind of coin, and a fund beside the company below.
  ...['BTC', 'ETH', 'HYPE', 'USDC', 'XAUT', 'DOGE', 'EUR'].map((base) => ({
    kind: 'one' as const,
    ...coin(base),
  })),
  { kind: 'one', ...company('SPY') },
  { kind: 'group', name: 'Chips', members: [company('AMD'), company('MU')] },
  ...INSTRUMENT_CLASSES.map((cls) => ({
    kind: 'one' as const,
    ref: { cls, market: 'okx', id: 'A-USDT' },
    name: 'A',
  })),
  { kind: 'group', name: 'Mine', members: [coin('BTC'), coin('ETH')] },
  { kind: 'topic', words: 'penguins' },
]

describe('what can be asked', () => {
  test('every kind of thing has questions, and each has its words', () => {
    const { title, pick, note, gets, part }: Words = en.researchPage
    for (const about of abouts) {
      const questions = questionsFor(about)
      expect(questions.length).toBeGreaterThanOrEqual(3)
      for (const question of questions)
        for (const words of [title, pick, note, gets])
          expect(words[question]).toBeTruthy()
    }
    for (const { parts } of Object.values(RECIPES))
      for (const { id } of parts) expect(part[id]).toBeTruthy()
  })

  test('what goes in is what they chose, even when that is nothing', () => {
    expect(partsOf(askOf())).toEqual([
      'trend',
      'averages',
      'volume',
      'breaks',
      'range',
    ])
    expect(partsOf(askOf({ parts: [] }))).toEqual([])
  })
})

describe('two asks that are the same one', () => {
  const same = (a: Parameters<typeof askOf>[0], b: typeof a) =>
    askKey(askOf(a)) === askKey(askOf(b))
  const one = (about: ReturnType<typeof coin>) =>
    ({ about: { kind: 'one', ...about } }) as const

  test('a coin is one coin, whoever lists it and whatever it is priced in', () => {
    expect(same(one(coin('SOL')), one(coin('SOL', 'kraken')))).toBe(true)
    expect(
      same(one(coin('SOL')), {
        about: {
          kind: 'one',
          ref: { cls: 'perp', market: 'okx-futures', id: 'SOL-USDC-USDC' },
          name: 'SOL',
        },
      }),
    ).toBe(true)
    expect(same(one(coin('SOL')), one(coin('ETH')))).toBe(false)
  })

  test('two tokens with one name on two chains are two', () => {
    const token = (market: string, id: string) => ({
      about: {
        kind: 'one' as const,
        ref: { cls: 'dex' as const, market, id },
        name: 'PENGU',
      },
    })
    expect(
      same(token('jupiter', 'aaa-USDC'), token('jupiter', 'bbb-USDC')),
    ).toBe(false)
    expect(
      same(token('jupiter', 'aaa-USDC'), token('jupiter', 'aaa-SOL')),
    ).toBe(true)
  })

  test('the question counts, what goes in and where it reads do not', () => {
    expect(same({ question: 'chart' }, { question: 'why' })).toBe(false)
    expect(same({}, { parts: ['trend'], where: 'terminal' })).toBe(true)
  })

  test('words count, however they were typed', () => {
    const about = { kind: 'topic' as const, words: 'Penguins!' }
    expect(same({ about }, { about: { ...about, words: ' penguins ' } })).toBe(
      true,
    )
    expect(same({ words: 'Is it over?' }, { words: 'is it  OVER' })).toBe(true)
    expect(same({ words: 'Is it over?' }, {})).toBe(false)
  })

  test('a group is its members, in any order', () => {
    const group = (name: string, ...symbols: Array<string>) => ({
      about: {
        kind: 'group' as const,
        name,
        members: symbols.map((s) => coin(s)),
      },
    })
    expect(same(group('Mine', 'BTC', 'ETH'), group('Big', 'ETH', 'BTC'))).toBe(
      true,
    )
    expect(same(group('Mine', 'BTC', 'ETH'), group('Mine', 'BTC'))).toBe(false)
  })

  test('and so is what it is compared with', () => {
    const compare = (...others: Array<string>) => ({
      ...one(company('NVDA')),
      question: 'compare' as const,
      others: others.map(company),
    })
    expect(same(compare('AMD', 'TSM'), compare('TSM', 'AMD'))).toBe(true)
    expect(same(compare('AMD'), compare('TSM'))).toBe(false)
  })
})

test('a question is told apart from the name of something', () => {
  for (const words of [
    'Is SOL done falling?',
    '¿Por qué cae?',
    'was kostet das？',
  ])
    expect(isWholeQuestion(words)).toBe(true)
  for (const words of ['penguins', 'AI chip makers', 'Pudgy Penguins'])
    expect(isWholeQuestion(words)).toBe(false)
})

describe('how far it goes', () => {
  test('more effort reads more and takes longer', () => {
    const depths = (['low', 'medium', 'high', 'xhigh', 'max'] as const).map(
      (effort) => depthOf(effort),
    )
    for (const key of ['steps', 'searches', 'pages', 'minutes'] as const)
      expect(depths.map((depth) => depth[key])).toEqual(
        [...depths.map((depth) => depth[key])].sort((a, b) => a - b),
      )
    expect(depthOf(null)).toEqual(depthOf('medium'))
  })

  test('a chart needs no web, and less time', () => {
    const chart = askOf({ question: 'chart' as AskQuestion })
    expect(readsPricesOnly(chart)).toBe(true)
    expect(readsPricesOnly(askOf({ question: 'why' }))).toBe(false)
    expect(readsPricesOnly(askOf({ question: 'why', where: 'terminal' }))).toBe(
      true,
    )
    expect(depthOf('medium', chart).minutes).toBeLessThan(
      depthOf('medium', askOf({ question: 'why' })).minutes,
    )
  })
})
