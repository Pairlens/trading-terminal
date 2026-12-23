// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { Glob } from 'bun'
import { searchPages } from '../search'
import type { SearchPage } from '../search'

// The real pages, so a renamed article that a search depends on fails here.
const DOCS = `${import.meta.dir}/../../../content/docs`
const field = (text: string, name: string) =>
  new RegExp(`^${name}: (.+)$`, 'm').exec(text)?.[1] ?? ''
const pages: Array<SearchPage> = await Promise.all(
  [...new Glob('*.{md,mdx}').scanSync(DOCS)].map(async (file) => {
    const text = await Bun.file(`${DOCS}/${file}`).text()
    return {
      id: file.replace(/\.mdx?$/, ''),
      title: field(text, 'title'),
      description: field(text, 'description'),
    }
  }),
)

describe('docs search', () => {
  const first = (query: string) => searchPages(pages, query).hits[0]?.id

  test.each([
    ['how do I buy', 'place-an-order'],
    ['order book', 'order-book'],
    ['polymarket', 'prediction-markets'],
    ['paper trading', 'paper-trading'],
    ['shortcuts', 'keyboard-shortcuts'],
    ['nft', 'nft-trading'],
    ['stop loss', 'risk-guardrails'],
    ['phone', 'mobile-terminal'],
  ])('"%s" leads with %s', (query, id) => {
    expect(first(query)).toBe(id)
  })

  test('shows four at most, and says how many there are', () => {
    const { summary, hits } = searchPages(pages, 'trading')
    expect(hits).toHaveLength(4)
    expect(Number.parseInt(summary, 10)).toBeGreaterThan(4)
  })

  test('offers four pages that exist when nothing matches', () => {
    const { summary, hits } = searchPages(pages, 'zzzz')
    expect(summary).toStartWith('Nothing by that name')
    expect(hits).toHaveLength(4)
  })
})
