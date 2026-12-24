// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { closeTab, openTab, seedTabs } from '../instrument-tabs'
import type { MarketRef } from '@pairlens/shared/market-ref'

const spot = (id: string, market = 'okx'): MarketRef => ({
  cls: 'spot',
  market,
  id,
})
const OPEN = ['spot:okx:BTC-USDT', 'spot:okx:ETH-USDT', 'spot:okx:SOL-USDT']

describe('instrument tabs', () => {
  test('a tab you go back to stays where it was', () => {
    expect(openTab(OPEN, spot('BTC-USDT'))).toBe(OPEN)
  })

  test('something new opens at the end', () => {
    expect(openTab(OPEN, spot('XRP-USDT'))).toEqual([
      ...OPEN,
      'spot:okx:XRP-USDT',
    ])
  })

  test('another venue is the same tab', () => {
    expect(openTab(OPEN, spot('ETH-USDT', 'kraken'))).toEqual([
      'spot:okx:BTC-USDT',
      'spot:kraken:ETH-USDT',
      'spot:okx:SOL-USDT',
    ])
  })

  test('the perpetual of a pair is its own tab', () => {
    const perp: MarketRef = { cls: 'perp', market: 'okx', id: 'ETH-USDT' }
    expect(openTab(OPEN, perp)).toHaveLength(4)
  })

  test('past the limit the oldest makes room', () => {
    expect(openTab(OPEN, spot('XRP-USDT'), 3)).toEqual([
      'spot:okx:ETH-USDT',
      'spot:okx:SOL-USDT',
      'spot:okx:XRP-USDT',
    ])
  })

  test('closing goes to the neighbour that slides in, then to the left', () => {
    expect(closeTab(OPEN, spot('ETH-USDT')).next?.id).toBe('SOL-USDT')
    expect(closeTab(OPEN, spot('SOL-USDT')).next?.id).toBe('ETH-USDT')
    expect(closeTab(['spot:okx:BTC-USDT'], spot('BTC-USDT'))).toEqual({
      tabs: [],
      next: null,
    })
  })

  test('the first tabs are the last places, newest last, venue known', () => {
    expect(
      seedTabs([
        spot('BTC-USDT'),
        { cls: 'spot', id: 'DOGE-USDT' },
        spot('ETH-USDT'),
      ]),
    ).toEqual(['spot:okx:ETH-USDT', 'spot:okx:BTC-USDT'])
  })
})
