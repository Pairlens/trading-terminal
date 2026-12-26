// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { RECIPES, questionsFor } from '../ask'
import { addTokens, wordsToTry } from '../gather'
import { firstSearches, pageAllowed, withSites } from '../searches'
import { askOf, coin, company } from './fixtures'
import type { AskAbout } from '../ask'
import type { FoundToken } from '../report'

const now = new Date('2026-12-26T00:00:00Z')
const nvda = { kind: 'one' as const, ...company('NVDA') }

describe('the first searches', () => {
  test('two to four for every question, as many as a provider runs', () => {
    const abouts: Array<AskAbout> = [
      nvda,
      { kind: 'one', ...coin('SOL') },
      { kind: 'group', name: 'Mine', members: [coin('A'), coin('B')] },
      { kind: 'topic', words: 'penguins' },
    ]
    for (const about of abouts)
      for (const question of questionsFor(about)) {
        const request = firstSearches(askOf({ about, question }), 'Name', now)
        if (RECIPES[question].chartOnly) expect(request).toBeNull()
        else {
          const { length } = request!.search_queries!
          expect(length).toBeGreaterThanOrEqual(2)
          expect(length).toBeLessThanOrEqual(4)
        }
      }
  })

  test('their own words go first', () => {
    const words = 'Is the China ban priced in?'
    const { objective, search_queries } = firstSearches(
      askOf({ about: nvda, question: 'own', words }),
      'NVDA',
      now,
    )!
    expect(search_queries![0]).toBe(words)
    expect(objective).toContain(words)
    expect(search_queries!.join(' ')).toContain('December 2026')
    expect(search_queries!.join(' ')).not.toContain('crypto')
  })

  test('nothing leaves when only the terminal may be read', () => {
    expect(
      firstSearches(askOf({ question: 'why', where: 'terminal' }), 'SOL', now),
    ).toBeNull()
  })
})

describe('where it may read', () => {
  const from = (where: 'official' | 'sites', sites?: Array<string>) =>
    pageAllowed(askOf({ about: nvda, question: 'why', where, sites }), 'Nvidia')

  test('the sites they named, and what belongs to them', () => {
    const sites = ['https://www.Reuters.com/markets', 'sec.gov']
    const allowed = from('sites', sites)
    expect(allowed('https://www.reuters.com/a')).toBe(true)
    expect(allowed('https://data.sec.gov/a')).toBe(true)
    expect(allowed('https://notreuters.com/a')).toBe(false)
    expect(allowed('https://reuters.com.evil.example/a')).toBe(false)
    expect(allowed('nonsense')).toBe(false)
    expect(withSites('NVDA sales', askOf({ where: 'sites', sites }))).toBe(
      'NVDA sales site:reuters.com OR site:sec.gov',
    )
  })

  test('official is a public office, or the thing itself', () => {
    const allowed = from('official')
    for (const url of [
      'https://www.sec.gov/a',
      'https://www.ecb.europa.eu/a',
      'https://investor.nvidia.com/a',
    ])
      expect(allowed(url)).toBe(true)
    for (const url of [
      'https://nvidia-stock-news.com/a',
      'https://nvidia.evil.example/a',
      'https://news.example/a',
    ])
      expect(allowed(url)).toBe(false)
  })
})

describe('coins by a word', () => {
  test('several words, and one of each when there were many', () => {
    expect(wordsToTry('Penguins, pengu')).toEqual([
      'penguin',
      'penguins',
      'pengu',
    ])
    // Three letters and an s is a word of its own.
    expect(wordsToTry('gas')).toEqual(['gas'])
    expect(wordsToTry(' , ')).toEqual([])
  })

  test('the deepest pool first, and each coin once', () => {
    const token = (address: string, poolUsd: number) =>
      ({ chain: 'solana', address, poolUsd }) as FoundToken
    expect(
      addTokens(
        [token('a', 1), token('b', 5)],
        [token('a', 9), token('c', 3)],
      ).map(({ address, poolUsd }) => [address, poolUsd]),
    ).toEqual([
      ['a', 9],
      ['b', 5],
      ['c', 3],
    ])
  })
})
