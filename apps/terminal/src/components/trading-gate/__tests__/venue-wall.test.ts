// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { wallTiles } from '../venue-wall'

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

describe('a tile says when a venue has its coins here and no perpetuals', () => {
  test('ByBit in Europe, where they are to look at only', () => {
    expect(inCountry('ES')).toEqual({
      okx: ['regional', false],
      binance: ['open', false],
      bybit: ['regional', true],
    })
  })

  test('Binance in the US, where they are not there at all', () => {
    expect(inCountry('US')).toEqual({
      okx: ['regional', false],
      binance: ['regional', true],
      bybit: ['refused', false],
    })
  })
})
