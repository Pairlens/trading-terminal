// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { keepKnownLinks } from '../known-links'

const sources = [
  { url: 'https://www.example.com/news/btc?id=7', title: 'BTC' },
  { url: 'https://en.wikipedia.org/wiki/Fork_(blockchain)', title: 'Fork' },
]
const keep = (report: string) => keepKnownLinks(report, sources)

describe('keepKnownLinks', () => {
  test('a page that was read stays, spelled the way the list has it', () => {
    expect(
      keep('[BTC](https://example.com/news/btc/?id=7&utm_source=x) up'),
    ).toBe('[BTC](https://www.example.com/news/btc?id=7) up')
    expect(
      keep('A [fork](https://en.wikipedia.org/wiki/Fork_(blockchain)).'),
    ).toBe('A [fork](https://en.wikipedia.org/wiki/Fork_(blockchain)).')
  })

  test('any other loses its address and keeps its words', () => {
    expect(keep('It [fell](https://made-up.example/a "t") 3%.')).toBe(
      'It fell 3%.',
    )
    expect(keep('[it](https://example.com/news/btc?id=8)')).toBe('it')
  })

  test('a picture never stays, a known page or not', () => {
    expect(keep('a ![chart](https://www.example.com/news/btc?id=7) b')).toBe(
      'a  b',
    )
    expect(keep('![](https://made-up.example/p.png?q=1)')).toBe('')
  })

  test('an address on its own becomes a link or goes', () => {
    expect(keep('See https://www.example.com/news/btc?id=7.')).toBe(
      'See [www.example.com](https://www.example.com/news/btc?id=7).',
    )
    expect(keep('See <https://made-up.example/a>, then.')).toBe('See , then.')
  })

  test('takes the brackets some models quote with', () => {
    expect(keep('【BTC](https://example.com/news/btc?id=7)】')).toBe(
      '[BTC](https://www.example.com/news/btc?id=7)',
    )
  })
})
