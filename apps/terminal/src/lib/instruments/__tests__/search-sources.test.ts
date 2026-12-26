// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { listedInOrder, stillMatching } from '../search-sources'
import type { Instrument } from '@pairlens/shared/instrument-types'

const source = (id: string, arrivedAt: number, rows = 1) => ({
  id,
  arrivedAt,
  rows,
})

describe('listedInOrder', () => {
  test('first to answer, first listed', () => {
    expect(
      listedInOrder(
        [],
        [source('base', 30), source('jupiter', 10), source('bsc', 20)],
      ),
    ).toEqual(['jupiter', 'bsc', 'base'])
  })

  test('a place once taken is kept, however slow the next answer is', () => {
    expect(
      listedInOrder(['base'], [source('jupiter', 10), source('base', 99)]),
    ).toEqual(['base', 'jupiter'])
  })

  test('who has nothing to show goes last and holds no place', () => {
    expect(
      listedInOrder(
        ['base'],
        [
          source('base', 10, 0),
          source('jupiter', Infinity, 0),
          source('bsc', 5),
        ],
      ),
    ).toEqual(['bsc', 'base', 'jupiter'])
  })
})

describe('stillMatching', () => {
  const token = (symbol: string, name: string, address?: string) =>
    ({ symbol, name, address }) as unknown as Instrument
  const items = [
    token('Bonk-USDC', 'Bonk', 'DezXAZ8z7Pnr'),
    token('BONE-USDC', 'Bone ShibaSwap'),
  ]

  test('keeps the rows the longer query would find too', () => {
    expect(stillMatching(items, 'bon')).toHaveLength(2)
    expect(stillMatching(items, 'bonk').map((i) => i.name)).toEqual(['Bonk'])
  })

  test('every word has to be there, whatever separates them', () => {
    expect(stillMatching(items, 'bonk/usdc')).toHaveLength(1)
    expect(stillMatching(items, 'usdc bonk')).toHaveLength(1)
    expect(stillMatching(items, 'bonk eur')).toHaveLength(0)
  })

  test('a pasted contract keeps its token', () => {
    expect(stillMatching(items, 'dezxaz8z')).toHaveLength(1)
  })

  test('nothing typed keeps nothing', () => {
    expect(stillMatching(items, '  ')).toEqual([])
  })
})
