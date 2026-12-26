// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import type { NftCollectionSummary } from '@pairlens/shared/nft-types'

import { bothSides, floorMovers } from '@/lib/nft/movers'

const row = (name: string, floorChange24h?: number): NftCollectionSummary => ({
  chain: 'ethereum',
  contract: name,
  name,
  priceCurrency: 'ETH',
  ...(floorChange24h === undefined ? {} : { floorChange24h }),
})
const names = (rows: Array<NftCollectionSummary>) => rows.map((r) => r.name)

const day = floorMovers([
  row('up1', 0.01),
  row('held', 0),
  row('down9', -0.09),
  row('unknown'),
  row('up5', 0.05),
  row('up3', 0.03),
  row('down2', -0.02),
  row('up2', 0.02),
])

describe('floorMovers', () => {
  test('ranks each side by how far it moved, and leaves out what held', () => {
    expect(names(day.gainers)).toEqual(['up5', 'up3', 'up2', 'up1'])
    expect(names(day.losers)).toEqual(['down9', 'down2'])
  })
})

describe('bothSides', () => {
  test('shows everything when it fits', () => {
    expect(bothSides(day, 6)).toEqual(day)
  })

  test('shares the rows, keeping one for the button', () => {
    const shown = bothSides(day, 5)
    expect(names(shown.gainers)).toEqual(['up5', 'up3'])
    expect(names(shown.losers)).toEqual(['down9', 'down2'])
  })

  test('gives the places one side does not need to the other', () => {
    const oneSided = floorMovers([
      row('a', 0.4),
      row('b', 0.3),
      row('c', 0.2),
      row('d', 0.1),
      row('e', -0.1),
    ])
    const shown = bothSides(oneSided, 4)
    expect(names(shown.gainers)).toEqual(['a', 'b'])
    expect(names(shown.losers)).toEqual(['e'])
  })

  test('keeps one of each in a pane two rows tall', () => {
    const shown = bothSides(day, 1)
    expect(names(shown.gainers)).toEqual(['up5'])
    expect(names(shown.losers)).toEqual(['down9'])
  })
})
