// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A ranking does not wait for the slowest of its rows.
 *
 * The figures of the first fifteen rows are a request each. They were asked for
 * four at a time and the list came when the last had arrived, so one collection
 * that took its time kept fifty off the screen.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { clearCollectionCaches, fetchCollections } from '../collections-client'

const realFetch = globalThis.fetch
const SLUGS = Array.from({ length: 20 }, (_, at) => `slow-figures-${at}`)
const SLOW = SLUGS[3]

let asked: Array<string> = []
let most = 0
let finish: (() => void) | null = null

const figures = () =>
  new Response(
    JSON.stringify({
      total: { floor_price: 2, floor_price_symbol: 'ETH' },
      intervals: [{ interval: 'one_day', volume: 7, sales: 3 }],
    }),
  )

beforeEach(() => {
  clearCollectionCaches()
  asked = []
  most = 0
  finish = null
  let open = 0
  globalThis.fetch = (async (input: unknown) => {
    const path = String(input).replace(/^https:\/\/[^/]+\/api\/v2/, '')
    asked.push(path)
    if (!path.endsWith('/stats')) {
      return new Response(
        JSON.stringify({
          collections: SLUGS.map((slug) => ({
            collection: slug,
            name: slug,
            contracts: [{ address: `0x${slug}`, chain: 'ethereum' }],
          })),
        }),
      )
    }
    open += 1
    most = Math.max(most, open)
    await new Promise<void>((done) => {
      if (path.includes(`/${SLOW}/`)) finish = done
      else setTimeout(done, 5)
    })
    open -= 1
    return figures()
  }) as typeof globalThis.fetch
})

afterEach(() => {
  finish?.()
  globalThis.fetch = realFetch
  clearCollectionCaches()
})

describe('a ranking with one slow row', () => {
  test('comes without it, says so, and has it the next time', async () => {
    const first = await fetchCollections('key', undefined, 'volume24h', 20)
    expect(first.collections).toHaveLength(20)
    expect(first.incomplete).toBe(true)
    const row = (list: typeof first, slug: string) =>
      list.collections.find((each) => each.slug === slug)
    expect(row(first, SLOW)?.floorPrice).toBeUndefined()
    expect(row(first, SLUGS[4])?.floorPrice).toBe(2)
    // All fifteen at once, not one behind the other.
    expect(most).toBe(15)

    finish?.()
    const second = await fetchCollections('key', undefined, 'volume24h', 20)
    expect(second.incomplete).toBeUndefined()
    expect(row(second, SLOW)?.floorPrice).toBe(2)
    // It was waited for and not asked for again.
    expect(asked.filter((path) => path.includes(`/${SLOW}/`))).toHaveLength(1)
  })
})
