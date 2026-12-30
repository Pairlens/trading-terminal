// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { closedByReason, wallTiles } from '../venue-wall'
import i18n, { languageReady } from '@/lib/i18n'

await languageReady
const t = i18n.getFixedT('en')

const MARKETS = ['okx', 'okx-futures', 'binance', 'binance-futures', 'bybit']
  .concat('bybit-futures')
  .map((value) => ({ value, label: value }))

const inCountry = (country: string) =>
  Object.fromEntries(
    wallTiles(MARKETS, country, 'EVM').map(({ id, access, noPerps }) => [
      id,
      [access.kind, noPerps],
    ]),
  )

describe('a tile says what a country does to a venue', () => {
  test('in Spain, where ByBit has its coins and no perpetuals', () => {
    expect(inCountry('ES')).toEqual({
      okx: ['regional', false],
      binance: ['look', false],
      bybit: ['regional', true],
    })
  })

  test('in the US, where ByBit does not even answer', () => {
    expect(inCountry('US')).toEqual({
      okx: ['regional', false],
      binance: ['regional', true],
      bybit: ['refused', false],
    })
  })
})

describe('the closed ones, for a screen without room on the tiles', () => {
  const venues = (country: string) =>
    closedByReason(
      wallTiles(
        ['okx', 'kucoin', 'htx', 'mexc', 'gate', 'kalshi'].map((value) => ({
          value,
          label: value,
        })),
        country,
        'EVM',
      ),
      t,
    )

  test('stand together by reason', () => {
    expect(venues('ES')).toEqual([
      { reason: 'Sanctioned by the EU', venues: ['kucoin', 'htx'] },
      { reason: 'No EU licence', venues: ['mexc'] },
      { reason: 'It is Gate EU there', venues: ['gate'] },
      { reason: 'Blocked by the authorities', venues: ['kalshi'] },
    ])
  })

  test('are none where nothing is closed', () => {
    expect(venues('CL')).toEqual([])
    expect(venues('')).toEqual([])
  })
})
