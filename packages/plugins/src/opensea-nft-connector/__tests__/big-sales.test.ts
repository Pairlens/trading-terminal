// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A list of big sales has to find the big sales.
 *
 * OpenSea's market-wide page is two hundred prints of every chain, a few
 * minutes of mostly cheap ones. Filtering that by size answered "nothing that
 * big" on a day CryptoPunks sold sixteen times, so the tapes of the busiest
 * collections are read as well.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { fetchSales } from '../activity-client'
import { clearCollectionCaches } from '../collections-client'

const realFetch = globalThis.fetch
const NOW = Date.now()
let asked: Array<string> = []

const print = (
  collection: string,
  id: string,
  eth: number,
  minutesAgo: number,
  chain = 'ethereum',
) => ({
  event_type: 'sale',
  chain,
  quantity: 1,
  transaction: `0x${collection}${id}`,
  closing_date: Math.round((NOW - minutesAgo * 60_000) / 1000),
  nft: { identifier: id, collection, contract: `0x${collection}` },
  payment: {
    symbol: 'ETH',
    decimals: 18,
    quantity: `${eth * 1e6}000000000000`,
  },
})

const collection = (slug: string, name: string) => ({
  collection: slug,
  name,
  contracts: [{ address: `0x${slug}`, chain: 'ethereum' }],
})

function answer(path: string): unknown {
  if (path.startsWith('/collections/top')) {
    return {
      collections: [
        collection('punks', 'CryptoPunks'),
        collection('ape', 'Apes'),
      ],
    }
  }
  if (path.startsWith('/collections/punks')) {
    return {
      ...collection('punks', 'CryptoPunks'),
      pricing_currencies: {
        listing_currency: { symbol: 'ETH', usd_price: '3000' },
      },
    }
  }
  if (path.startsWith('/events/collection/punks')) {
    return {
      asset_events: [
        print('punks', '1', 28, 90),
        print('punks', '2', 30, 60 * 24 * 30),
      ],
    }
  }
  if (path.startsWith('/events/collection/ape')) {
    return { asset_events: [print('ape', '7', 6, 30), print('ape', '8', 1, 5)] }
  }
  if (path.startsWith('/events?')) {
    return {
      asset_events: [
        print('dust', '1', 0.001, 1),
        print('punks', '1', 28, 90),
        print('far', '3', 90, 2, 'base'),
      ],
    }
  }
  return null
}

beforeEach(() => {
  asked = []
  clearCollectionCaches()
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const path = String(input).split('/api/v2')[1] ?? ''
    asked.push(path)
    const body = answer(path)
    return Promise.resolve(
      new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 500 }),
    )
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

describe('big sales', () => {
  test('come from the busiest collections too, newest first, once each', async () => {
    const { sales } = await fetchSales('key', {
      chain: 'ethereum',
      minPriceUsd: 10_000,
    })
    expect(sales.map((sale) => [sale.collectionName, sale.tokenId])).toEqual([
      ['Apes', '7'],
      ['CryptoPunks', '1'],
    ])
    expect(sales[1]?.priceUsd).toBeCloseTo(84_000)
  })

  test('without a size, one page is the tape', async () => {
    const { sales } = await fetchSales('key', { chain: 'ethereum' })
    expect(sales).toHaveLength(2)
    expect(asked).toHaveLength(1)
  })
})
