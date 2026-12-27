// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import {
  LOGO_HOLDS_MS,
  NO_LOGO_HOLDS_MS,
  keepLogo,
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

  test('survive a storage somebody else wrote to', () => {
    stored.set('pairlens:symbol-logos', '{"not":"ours"}')
    expect(keptLogo('crypto:btc', 0)).toBeUndefined()
    resetLogosForTests()
    stored.set('pairlens:symbol-logos', '[["crypto:btc", 5, 1], 3, null]')
    expect(keptLogo('crypto:btc', 1)).toBeUndefined()
  })
})
