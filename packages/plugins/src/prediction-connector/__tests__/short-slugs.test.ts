// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { rememberShortSlugs } from '../exchange-host'
import { kalshiPredictionVenue } from '../venues/kalshi'
import { polymarketPredictionVenue } from '../venues/polymarket'

type Shortens = { shortenSlug: (slug?: string) => string }

const SLUGS = [
  'will-the-federal-reserve-decrease-interest-rates-by-25-basis-points',
  'democratic-presidential-nominee-2028',
  'Bitcoin above $100,000 on December 31?',
  '',
  undefined,
]

describe('rememberShortSlugs', () => {
  for (const venue of [polymarketPredictionVenue, kalshiPredictionVenue]) {
    it(`names ${venue.marketId}'s outcomes as ccxt does`, async () => {
      const Exchange = await venue.loadExchangeClass()
      const plain = new Exchange({}) as unknown as Shortens
      const remembers = new Exchange({}) as unknown as Shortens
      rememberShortSlugs(remembers)
      for (const slug of [...SLUGS, ...SLUGS]) {
        expect(remembers.shortenSlug(slug)).toBe(plain.shortenSlug(slug))
      }
    })
  }

  it('works a slug out once', () => {
    let worked = 0
    const exchange = {
      shortenSlug: (slug?: string) => {
        worked++
        return String(slug).toUpperCase()
      },
    }
    rememberShortSlugs(exchange)
    for (let i = 0; i < 5; i++) expect(exchange.shortenSlug('a-b')).toBe('A-B')
    expect(worked).toBe(1)
  })

  it('leaves a class without one alone', () => {
    expect(() => rememberShortSlugs({})).not.toThrow()
  })
})
