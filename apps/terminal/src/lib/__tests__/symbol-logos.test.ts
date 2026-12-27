// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import {
  LOGO_HOLDS_MS,
  NO_LOGO_HOLDS_MS,
  keepLogo,
  keepLogosOf,
  keptLogo,
  resetLogosForTests,
  saveLogosForTests,
} from '@/lib/symbol-logos'

const scope = globalThis as { localStorage?: unknown }
const before = scope.localStorage
let stored: Map<string, string>

beforeEach(() => {
  stored = new Map()
  scope.localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  }
  resetLogosForTests()
})
afterEach(() => {
  resetLogosForTests()
  if (before === undefined) delete scope.localStorage
  else scope.localStorage = before
})

/** Closing the terminal and opening it again. */
const restart = () => {
  saveLogosForTests()
  resetLogosForTests()
}

describe('logo addresses', () => {
  test('are still known at the next start', () => {
    keepLogo('crypto:btc', '/btc.webp', 1_000)
    keepLogo('crypto:zzz', null, 1_000)
    restart()
    expect(keptLogo('crypto:btc', 2_000)).toEqual({
      url: '/btc.webp',
      at: 1_000,
    })
    expect(keptLogo('crypto:zzz', 2_000)).toEqual({ url: null, at: 1_000 })
    expect(keptLogo('stocks:btc', 2_000)).toBeUndefined()
  })

  test('hold for a week, and "there is none" for a day', () => {
    keepLogo('crypto:btc', '/btc.webp', 0)
    keepLogo('crypto:zzz', null, 0)
    expect(keptLogo('crypto:zzz', NO_LOGO_HOLDS_MS - 1)).toBeDefined()
    expect(keptLogo('crypto:zzz', NO_LOGO_HOLDS_MS)).toBeUndefined()
    expect(keptLogo('crypto:btc', LOGO_HOLDS_MS - 1)).toBeDefined()
    expect(keptLogo('crypto:btc', LOGO_HOLDS_MS)).toBeUndefined()
  })

  test('do not grow without end: the oldest go first', () => {
    for (let i = 0; i < 600; i += 1) keepLogo(`crypto:${i}`, '/x.webp', i)
    keepLogo('crypto:0', '/x.webp', 600)
    restart()
    expect(keptLogo('crypto:0', 700)).toBeDefined()
    expect(keptLogo('crypto:1', 700)).toBeUndefined()
    expect(keptLogo('crypto:599', 700)).toBeDefined()
  })

  test('come along with a list of coins, so nobody has to ask', () => {
    keepLogo('crypto:zec', null, 1_000)
    keepLogosOf(
      [
        { symbol: 'BTC', logoUrl: '/btc.webp' },
        { symbol: 'ZEC', logoUrl: '/zec.webp' },
        { symbol: 'NEW', logoUrl: null },
        { symbol: 'ETH', logoUrl: 'https://coingecko.test/eth.png' },
      ],
      2_000,
    )
    restart()
    expect(keptLogo('crypto:btc', 3_000)?.url).toBe('/btc.webp')
    expect(keptLogo('crypto:zec', 3_000)?.url).toBe('/zec.webp')
    // Not named, or a picture of somebody else's: those are still looked up.
    expect(keptLogo('crypto:new', 3_000)).toBeUndefined()
    expect(keptLogo('crypto:eth', 3_000)).toBeUndefined()
  })

  test('from a list do not make an address look newer than it is', () => {
    keepLogo('crypto:btc', '/btc.webp', 0)
    keepLogosOf([{ symbol: 'BTC', logoUrl: '/btc.webp' }], 1_000)
    expect(keptLogo('crypto:btc', 1_000)?.at).toBe(0)
  })

  test('survive a storage somebody else wrote to', () => {
    stored.set('pairlens:symbol-logos', '{"not":"ours"}')
    expect(keptLogo('crypto:btc', 0)).toBeUndefined()
    resetLogosForTests()
    stored.set('pairlens:symbol-logos', '[["crypto:btc", 5, 1], 3, null]')
    expect(keptLogo('crypto:btc', 1)).toBeUndefined()
  })
})
