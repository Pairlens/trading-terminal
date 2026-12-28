// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { judgeCoin, opensOn, venuesAt, venuesOf, venuesToShow } from '../coin'
import type { BulkTickersResponse } from '@pairlens/shared/instrument-types'
import type { CoinVenue } from '../coin'

const listed = (
  market: string,
  tickers: Array<[symbol: string, price: number, volume?: number]>,
): BulkTickersResponse => ({
  market,
  ts: 0,
  tickers: tickers.map(([symbol, price, volume24h]) => ({
    symbol,
    price,
    change24h: 1,
    ...(volume24h === undefined ? {} : { volume24h }),
  })),
})

const venue = (market: string, price: number, volume: number): CoinVenue => ({
  market,
  pair: 'RIVER-USDT',
  price,
  change: 1,
  volume,
})

describe('venuesOf', () => {
  const found = venuesOf(
    [
      listed('okx', [
        ['RIVER-EUR', 1.1, 900_000],
        ['RIVER-USDC', 1.3, 10],
        ['RIVER-USDT', 1.3, 500],
        ['BTC-USDT', 49_000, 1e9],
      ]),
      listed('gate', [['RIVER-USDT', 1.31, 90_000]]),
      listed('htx', [['RIVER-USDT', 1.29]]),
    ],
    new Set(['RIVER']),
  )

  test('only the coins asked for, busiest exchange first', () => {
    expect([...found.keys()]).toEqual(['RIVER'])
    expect(found.get('RIVER')!.map(({ market }) => market)).toEqual([
      'gate',
      'okx',
      'htx',
    ])
  })

  test('the pair against the dollar that trades most', () => {
    expect(found.get('RIVER')![1].pair).toBe('RIVER-USDT')
  })

  test('an exchange that says no volume is unknown, not zero', () => {
    expect(found.get('RIVER')![2].volume).toBeNull()
  })

  test('another coin with the same ticker is left out', () => {
    expect(venuesAt(found, 'RIVER', 1.3)).toHaveLength(3)
    expect(venuesAt(found, 'RIVER', 0.01)).toHaveLength(0)
  })
})

describe('opensOn', () => {
  const all = [venue('gate', 1, 90), venue('okx', 1, 5)]
  test('the exchange in use when it lists the coin', () => {
    expect(opensOn(all, 'okx')!.market).toBe('okx')
  })
  test('the busiest one when it does not', () => {
    expect(opensOn(all, 'kraken')!.market).toBe('gate')
    expect(opensOn([], 'okx')).toBeNull()
  })
})

describe('judgeCoin', () => {
  const calm = {
    change: 11,
    marketChange: -0.5,
    sectorChange: null,
    times: 2,
    venues: [venue('gate', 1, 60_000), venue('okx', 1.01, 50_000)],
    volume: 200_000,
  }

  test('nothing to say about it, and it moved alone', () => {
    expect(judgeCoin(calm)).toEqual({
      tone: 'none',
      warnings: [],
      like: 'nobody',
    })
  })

  test('its sector explains it before the market does', () => {
    expect(judgeCoin({ ...calm, sectorChange: 6 }).like).toBe('sector')
    expect(judgeCoin({ ...calm, change: 0.4 }).like).toBe('market')
  })

  test('exchanges that disagree on the price', () => {
    const { tone, warnings } = judgeCoin({
      ...calm,
      venues: [venue('gate', 0.24, 60_000), venue('kucoin', 0.17, 30_000)],
    })
    expect(tone).toBe('bad')
    expect(warnings[0]).toMatchObject({
      kind: 'disagree',
      low: { market: 'kucoin' },
      high: { market: 'gate' },
    })
  })

  test('a price nobody trades at does not count as one', () => {
    const { warnings } = judgeCoin({
      ...calm,
      venues: [venue('gate', 0.24, 60_000), venue('htx', 0.17, 300)],
    })
    expect(warnings).toEqual([])
  })

  test('one exchange with nearly all of it is one warning', () => {
    const { tone, warnings } = judgeCoin({
      ...calm,
      venues: [venue('gate', 1, 190_000), venue('okx', 1, 10_000)],
    })
    expect(tone).toBe('one')
    expect(warnings).toEqual([
      { kind: 'oneVenue', market: 'gate', share: 0.95 },
    ])
  })

  test('little trading, unless little is still millions', () => {
    expect(judgeCoin({ ...calm, times: 0.2 }).warnings[0].kind).toBe('little')
    expect(
      judgeCoin({ ...calm, times: 0.2, volume: 90_000_000 }).warnings,
    ).toEqual([])
  })

  test('a listing without trades is not where it trades', () => {
    const { tone, warnings } = judgeCoin({
      ...calm,
      venues: [venue('htx', 1, 0)],
    })
    expect(tone).toBe('one')
    expect(warnings).toEqual([{ kind: 'deserted', market: 'htx', volume: 0 }])
    // An exchange that does not say is not one without trades.
    expect(
      judgeCoin({ ...calm, venues: [{ ...venue('gate', 1, 0), volume: null }] })
        .warnings,
    ).toEqual([])
  })

  test('no exchange is no answer', () => {
    expect(judgeCoin({ ...calm, venues: [] }).tone).toBe('unknown')
  })
})

describe('venuesToShow', () => {
  const all = 'abcdefg'.split('').map((id, i) => venue(id, 1 + i, 100 - i))
  const names = (rows: Array<CoinVenue>) => rows.map(({ market }) => market)

  test('the one in use leads', () => {
    expect(names(venuesToShow(all, 'c'))).toEqual(['c', 'a', 'b', 'd', 'e'])
  })
  test('one row less where the one in use says it has no such coin', () => {
    expect(names(venuesToShow(all, 'okx'))).toEqual(['a', 'b', 'c', 'd'])
  })
  test('the two that disagree are on it', () => {
    const shown = venuesToShow(all, 'a', {
      kind: 'disagree',
      low: all[0],
      high: all[6],
    })
    expect(names(shown)).toEqual(['a', 'g', 'b', 'c', 'd'])
  })
})
