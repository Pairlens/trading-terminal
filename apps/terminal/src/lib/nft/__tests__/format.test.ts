// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { formatNftPrice, nftRowKey, openSeaCollectionUrl } from '../format'

describe('formatNftPrice', () => {
  test('a price under a ten-thousandth is not zero', () => {
    expect(formatNftPrice(0.0000125)).toBe('0.0000125')
    expect(formatNftPrice(0.00001254321)).toBe('0.0000125')
  })

  test('zero is zero, and an ordinary floor keeps four decimals', () => {
    expect(formatNftPrice(0)).toBe('0')
    expect(formatNftPrice(0.53)).toBe('0.53')
    expect(formatNftPrice(0.12345)).toBe('0.1235')
  })
})

describe('nftRowKey', () => {
  test('two collections in one contract are two rows', () => {
    const contract = '0xa7d8d9ef8d8ce8992df33d8b8cf4aebabd5bd270'
    expect(
      nftRowKey({ chain: 'ethereum', contract, slug: 'meridian' }),
    ).not.toBe(nftRowKey({ chain: 'ethereum', contract, slug: 'ringers' }))
  })
})

test('the OpenSea page is the collection by name', () => {
  expect(openSeaCollectionUrl('azuki')).toBe(
    'https://opensea.io/collection/azuki',
  )
})
