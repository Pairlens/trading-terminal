// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { INSTRUMENT_CLASSES } from '@pairlens/shared/market-ref'

import { Library, firstSearch, parseWebSearchResponse } from '../web'

const page = (url: string, excerpt = 'text') => ({
  url,
  title: url,
  excerpt,
  publishDate: null,
})

describe('parseWebSearchResponse', () => {
  test('drops what is not a page, and what is there twice', () => {
    expect(
      parseWebSearchResponse({
        results: [
          {
            url: ' https://a.com ',
            title: 'A',
            excerpt: 'x',
            publishDate: '1',
          },
          { url: 'https://a.com', title: 'again' },
          { url: 'javascript:alert(1)', title: 'no' },
          { title: 'no address' },
          null,
          { url: 'https://b.com', title: '', excerpt: 7 },
        ],
      }),
    ).toEqual([
      { url: 'https://a.com', title: 'A', excerpt: 'x', publishDate: '1' },
      {
        url: 'https://b.com',
        title: 'https://b.com',
        excerpt: '',
        publishDate: null,
      },
    ])
  })

  test('anything else is no results', () => {
    for (const raw of [null, undefined, 'text', {}, { results: 'no' }])
      expect(parseWebSearchResponse(raw)).toEqual([])
  })
})

describe('the library', () => {
  test('answers with what was new and numbers pages as they came', () => {
    const library = new Library()
    library.add([page('https://a.com'), page('https://b.com')])
    expect(library.add([page('https://b.com'), page('https://c.com')])).toEqual(
      [page('https://c.com')],
    )
    expect(library.sources().map(({ url }) => url)).toEqual([
      'https://a.com',
      'https://b.com',
      'https://c.com',
    ])
  })

  test('a page that was opened has more room than one that was found', () => {
    const library = new Library()
    library.add([page('https://a.com', 'x'.repeat(5_000))])
    expect(library.text().length).toBeLessThan(1_100)
    library.open(page('https://a.com', 'y'.repeat(5_000)))
    expect(library.text().length).toBeGreaterThan(5_000)
    // Only a page that is there already.
    library.open(page('https://z.com'))
    expect(library.has('https://z.com')).toBe(false)
  })
})

describe('firstSearch', () => {
  const now = new Date('2026-12-26T00:00:00Z')

  test('four searches for every kind, as many as a provider runs', () => {
    for (const cls of INSTRUMENT_CLASSES) {
      const subject = { cls, market: 'okx', id: 'BTC-USDT' }
      expect(
        firstSearch(subject, 'Bitcoin', '', now).search_queries,
      ).toHaveLength(4)
      expect(
        firstSearch(subject, 'Bitcoin', 'Why did it drop?', now).search_queries,
      ).toHaveLength(4)
    }
  })

  test('the question goes first', () => {
    const { objective, search_queries } = firstSearch(
      { cls: 'stocks', market: 'alpaca', id: 'NVDA' },
      'NVDA',
      'Is the China ban priced in?',
      now,
    )
    expect(search_queries![0]).toBe('Is the China ban priced in?')
    expect(objective).toContain('Is the China ban priced in?')
    expect(search_queries!.join(' ')).toContain('December 2026')
    expect(search_queries!.join(' ')).not.toContain('crypto')
  })
})
