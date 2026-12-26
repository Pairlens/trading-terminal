// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { Library, parseWebSearchResponse } from '../web'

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

  test('takes in nothing from where it may not read', () => {
    const library = new Library((url) => url.startsWith('https://a.com'))
    const pages = [page('https://a.com/1'), page('https://b.com/1')]
    expect(library.add(pages)).toEqual([pages[0]])
    expect(library.has('https://b.com/1')).toBe(false)
  })
})
