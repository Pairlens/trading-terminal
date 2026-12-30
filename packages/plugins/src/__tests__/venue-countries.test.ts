// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a venue may not be used. The lists themselves come from the venues and
 * the authorities, so what is held down here is how they are read, and a few
 * countries that were checked by hand.
 */
import { describe, expect, test } from 'bun:test'

import {
  VENUES_WITH_RULES,
  mayPractise,
  opensSomething,
  sayWhyNot,
  whyNot,
} from '../venue-countries'

/** The reason alone. */
const reason = (market: string, country: string) => {
  const closed = whyNot(market, country)
  if (closed === null) return null
  const { venue: _venue, ...why } = closed
  return why
}

/** Every venue that is closed there, and what is said about it. */
const closedIn = (country: string) =>
  Object.fromEntries(
    VENUES_WITH_RULES.flatMap((market) => {
      const why = reason(market, country)
      return why ? [[market, why]] : []
    }),
  )

describe('where a venue may not be used', () => {
  test('Spain', () => {
    expect(closedIn('ES')).toEqual({
      binance: { why: 'licence' },
      'binance-futures': { why: 'licence' },
      bitfinex: { why: 'licence' },
      bitget: { why: 'elsewhere', name: 'Bitget EU' },
      'bybit-futures': { why: 'noFutures' },
      gate: { why: 'elsewhere', name: 'Gate EU' },
      htx: { why: 'sanctions', by: 'EU' },
      kalshi: { why: 'blocked', by: 'DGOJ' },
      kucoin: { why: 'sanctions', by: 'EU' },
      'kucoin-futures': { why: 'sanctions', by: 'EU' },
      mexc: { why: 'licence' },
      polymarket: { why: 'blocked', by: 'DGOJ' },
      upbit: { why: 'licence' },
    })
  })

  test('Argentina, where most are open', () => {
    expect(closedIn('AR')).toEqual({
      bitvavo: { why: 'terms' },
      gate: { why: 'terms' },
      polymarket: { why: 'terms' },
    })
  })

  test('the United States, where Kalshi is at home', () => {
    const closed = closedIn('US')
    expect(closed['kalshi']).toBeUndefined()
    expect(closed['coinbase']).toBeUndefined()
    expect(closed['kraken']).toBeUndefined()
    expect(closed['binance']).toBeUndefined()
    expect(closed['gate']).toEqual({ why: 'elsewhere', name: 'Gate US' })
    expect(closed['hyperliquid']).toEqual({ why: 'terms' })
  })

  test('sanctions of the EU do not reach Norway, its licences do', () => {
    expect(reason('htx', 'NO')).toEqual({ why: 'licence' })
    expect(reason('kucoin', 'NO')).toEqual({ why: 'licence' })
  })

  test('nobody is refused before they have said where they live', () => {
    expect(closedIn('')).toEqual({})
  })

  test('it reads a code however it is written', () => {
    expect(whyNot('polymarket', 'es')).toEqual(whyNot('polymarket', 'ES'))
    expect(reason('htx', 'UK')).toEqual({ why: 'sanctions', by: 'UK' })
  })

  test('a venue we have no list for is open', () => {
    expect(whyNot('coinbase', 'ES')).toBeNull()
    expect(whyNot('jupiter', 'KP')).toBeNull()
  })

  test('nothing is closed everywhere', () => {
    const PLACES = 'ES US GB AR BR JP DE NL SG AU IN AE MX CH KR ZA'.split(' ')
    for (const venue of VENUES_WITH_RULES) {
      const open = PLACES.filter((country) => whyNot(venue, country) === null)
      expect(`${venue} ${open.length > 0}`).toBe(`${venue} true`)
    }
  })

  test('every code is two capital letters that name a place', async () => {
    const source = await Bun.file(
      new URL('../venue-countries.ts', import.meta.url),
    ).text()
    const names = new Intl.DisplayNames(['en'], { type: 'region' })
    const lists = [...source.matchAll(/['`]([A-Z]{2}(?: [A-Z]{2})+)\s?['`$]/g)]
    expect(lists.length).toBeGreaterThan(20)
    for (const [, list] of lists) {
      for (const code of (list ?? '').split(' ')) {
        expect(`${code} ${names.of(code) !== code}`).toBe(`${code} true`)
      }
    }
  })
})

describe('getting out always works', () => {
  const order = (pair: string, side: string, reduceOnly?: boolean) =>
    opensSomething({ pair, side, reduceOnly })

  test('a sale of coins or of an outcome opens nothing', () => {
    expect(order('BTC-USDT', 'sell')).toBe(false)
    expect(order('KXBTCD-26AUG15-T53', 'sell')).toBe(false)
    expect(order('BTC-USDT', 'buy')).toBe(true)
    expect(order('KXBTCD-26AUG15-T53', 'buy')).toBe(true)
  })

  test('on futures either side opens, unless it may only close', () => {
    expect(order('BTC-USDT-USDT', 'sell')).toBe(true)
    expect(order('BTC-USD-USD', 'buy')).toBe(true)
    expect(order('BTC-USDT-USDT', 'sell', true)).toBe(false)
    expect(order('BTC-USDT-USDT', 'buy', true)).toBe(false)
  })
})

test('practice goes on where only the futures are closed', () => {
  expect(mayPractise({ why: 'noFutures' })).toBe(true)
  expect(mayPractise({ why: 'licence' })).toBe(false)
  expect(mayPractise({ why: 'sanctions', by: 'EU' })).toBe(false)
})

test('the reason in words', () => {
  expect(sayWhyNot({ venue: 'Kalshi', why: 'blocked', by: 'DGOJ' })).toBe(
    'The authorities there (DGOJ) have blocked Kalshi.',
  )
  expect(sayWhyNot({ venue: 'Kalshi', why: 'blocked' })).toBe(
    'The authorities there have blocked Kalshi.',
  )
  expect(sayWhyNot({ venue: 'Gate', why: 'elsewhere', name: 'Gate EU' })).toBe(
    'People there use Gate EU, an exchange of its own that Pairlens does not connect to yet.',
  )
})
