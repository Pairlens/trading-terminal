// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import type { WatchlistsState } from '@pairlens/persistence'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'
import { coin, company } from '@/lib/research/__tests__/fixtures'

installBrowserGlobals()

const { followedGroups, fromRef, onlyOnce } = await import('../find')
const { readResearchCard } = await import('../report-card')

const venueFor = (cls?: string) => (cls === 'stocks' ? 'alpaca' : 'okx')

describe('what somebody follows', () => {
  test('is one row per thing, whoever lists it', () => {
    const rows = [
      coin('BTC'),
      coin('BTC', 'kraken'),
      company('NVDA'),
      coin('ETH'),
    ]
    expect(onlyOnce(rows, 9).map(({ name }) => name)).toEqual([
      'BTC',
      'NVDA',
      'ETH',
    ])
    expect(onlyOnce(rows, 2)).toHaveLength(2)
  })

  test('a row without a venue gets the one its kind is read from', () => {
    expect(fromRef({ cls: 'stocks', id: 'NVDA' }, venueFor)).toEqual(
      company('NVDA'),
    )
  })

  test('a list can be asked about as a whole, the open one first', () => {
    const list = (id: string, ...symbols: Array<string>) => ({
      id,
      name: id,
      symbols: symbols.map((symbol) => `spot:okx:${symbol}-USDT`),
    })
    const groups = followedGroups(
      {
        lists: [
          list('Majors', 'BTC', 'ETH'),
          list('One', 'SOL'),
          list('Mine', 'SOL', 'AVAX', 'SOL'),
        ],
        activeListId: 'Mine',
      },
      venueFor,
    )
    expect(groups.map(({ name, members }) => [name, members.length])).toEqual([
      ['Mine', 2],
      ['Majors', 2],
    ])
  })
})

test('the card in the chat is drawn only for a report that is on the page', () => {
  expect(readResearchCard({ id: 'r-1', state: 'there' })).toEqual({
    id: 'r-1',
    there: true,
  })
  expect(readResearchCard({ id: 'r-1', state: 'working' })?.there).toBe(false)
  // What the tool of an older conversation answered.
  expect(readResearchCard({ report: '### Trend' })).toBeNull()
  expect(readResearchCard({ error: 'none' })).toBeNull()
  expect(readResearchCard(undefined)).toBeNull()
})
