// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A venue that may not be used where somebody lives, on its way to the app. */
import { beforeEach, describe, expect, test } from 'bun:test'
import { VENUES_WITH_RULES } from '@pairlens/plugins/venue-countries'

import type { OrderInHand } from '../closed-here'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()
const {
  assertMayConnect,
  assertMayOrder,
  closedHere,
  closedInShort,
  isVenueClosed,
  sayClosed,
} = await import('../closed-here')
const { COUNTRY_KEY } = await import('@/lib/region-settings')
const { COUNTRIES } = await import('@/lib/countries')
const { default: i18n } = await import('@/lib/i18n')

const live = (country: string) => localStorage.setItem(COUNTRY_KEY, country)

beforeEach(() => live('ES'))

const order = (asked: Partial<OrderInHand> = {}): OrderInHand => ({
  market: 'mexc',
  pair: 'BTC-USDT',
  side: 'buy',
  mode: 'live',
  ...asked,
})

const perp = (asked: Partial<OrderInHand> = {}) =>
  order({ market: 'kucoin-futures', pair: 'BTC-USDT-USDT', ...asked })

const refused = (what: () => void): string | null => {
  try {
    what()
    return null
  } catch (error) {
    if (!isVenueClosed(error)) throw error
    return error.message
  }
}

describe('an order', () => {
  test('that buys is refused, with the reason and what still works', () => {
    expect(refused(() => assertMayOrder(order()))).toBe(
      'MEXC is closed where you live. MEXC has no licence under MiCA, the EU law for crypto, so it may take no new business there. Nothing was sent. Selling, closing and cancelling still work.',
    )
  })

  test('is refused on paper just the same', () => {
    expect(refused(() => assertMayOrder(order({ mode: 'paper' })))).toContain(
      'MEXC is closed',
    )
  })

  test('that gets somebody out always goes', () => {
    assertMayOrder(order({ side: 'sell' }))
    assertMayOrder(perp({ side: 'sell', reduceOnly: true }))
    assertMayOrder(perp({ side: 'buy', reduceOnly: true }))
    // Three parts, and still not a perpetual: this sells what somebody holds.
    assertMayOrder(
      order({ market: 'kalshi', pair: 'KXBTCD-26AUG15-T53', side: 'sell' }),
    )
  })

  test('that sells a perpetual short opens something', () => {
    expect(refused(() => assertMayOrder(perp({ side: 'sell' })))).toContain(
      'sanctioned KuCoin',
    )
  })

  test('goes where the venue is open, and with no country it is not asked', () => {
    live('CL')
    assertMayOrder(order())
    live('')
    assertMayOrder(order())
  })
})

describe('ByBit has no futures for Europe, and a test network for everybody', () => {
  const bybit = { market: 'bybit-futures' }

  test('so paper goes and live does not', () => {
    assertMayOrder(perp({ ...bybit, mode: 'paper' }))
    assertMayConnect('bybit-futures', 'paper')
    expect(refused(() => assertMayOrder(perp(bybit)))).toContain('no futures')
    expect(refused(() => assertMayConnect('bybit-futures', 'live'))).toContain(
      'Paper trading still works',
    )
  })
})

describe('an account', () => {
  test('is not connected where the venue is closed', () => {
    expect(refused(() => assertMayConnect('polymarket', 'live'))).toContain(
      'DGOJ',
    )
    assertMayConnect('okx', 'live')
  })
})

test('every reason on the list has words', () => {
  const t = i18n.getFixedT('en')
  const wordless = VENUES_WITH_RULES.flatMap((venue) =>
    COUNTRIES.filter(({ code }) => {
      const closed = closedHere(venue, { country: code })
      if (!closed) return false
      const said = `${sayClosed(t, closed)} ${closedInShort(t, closed)}`
      return /venueClosed|\{\{|undefined/.test(said)
    }).map(({ code }) => `${venue} in ${code}`),
  )
  expect(wordless).toEqual([])
})
