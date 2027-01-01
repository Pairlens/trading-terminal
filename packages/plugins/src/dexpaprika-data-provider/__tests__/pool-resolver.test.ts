// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import {
  clearTokenDirectory,
  registerToken,
} from '@pairlens/market-engine/token-directory'
import { clearPoolCache, networkForMarket, resolvePool } from '../pool-resolver'

type Captured = { url: string }

/** Route fetches by URL substring → response JSON. */
function stubFetchRoutes(routes: Array<{ match: string; json: unknown }>): {
  calls: Array<Captured>
} {
  const calls: Array<Captured> = []
  globalThis.fetch = mock(async (url: unknown) => {
    const u = String(url)
    calls.push({ url: u })
    const route = routes.find((r) => u.includes(r.match))
    if (!route) return new Response('not found', { status: 404 })
    return new Response(JSON.stringify(route.json), { status: 200 })
  }) as unknown as typeof fetch
  return { calls }
}

/** A pool's own page: which of its coins comes first. */
function page(id: string, base: string, quote: string) {
  return {
    match: `/pools/${id}`,
    json: {
      id,
      base_token_id: base,
      quote_token_id: quote,
      tokens: [base, quote].map((token) => ({ id: token, symbol: token })),
    },
  }
}

const realFetch = globalThis.fetch
beforeEach(() => {
  clearPoolCache()
  clearTokenDirectory()
})
afterEach(() => {
  globalThis.fetch = realFetch
})

describe('networkForMarket', () => {
  it('maps DEX venues to their networks', () => {
    expect(networkForMarket('jupiter')).toBe('solana')
    expect(networkForMarket('base')).toBe('base')
    expect(networkForMarket('bsc')).toBe('bsc')
  })

  it('defaults to solana for unknown/CEX markets', () => {
    expect(networkForMarket('okx')).toBe('solana')
    expect(networkForMarket(undefined)).toBe('solana')
  })
})

describe('resolvePool — majors fast path (symbol scan)', () => {
  it('matches the deepest pool by token symbols', async () => {
    const { calls } = stubFetchRoutes([
      page('pool-sol-usdc', 'SOL', 'USDC'),
      {
        match: '/networks/solana/pools/search?',
        json: {
          results: [
            {
              id: 'pool-sol-usdc',
              chain: 'solana',
              dex_name: 'Raydium',
              volume_usd_24h: 1000,
              tokens: [{ symbol: 'SOL' }, { symbol: 'USDC' }],
            },
          ],
        },
      },
    ])

    const pool = await resolvePool('SOL-USDC', 'solana')
    expect(pool?.id).toBe('pool-sol-usdc')
    expect(pool?.leg).toBe('base')
    expect(calls).toHaveLength(2)
    // An unknown parameter is a 400 on this API and a missing symbol matches
    // nothing, so the exact spelling is the contract.
    expect(Object.fromEntries(new URL(calls[0].url).searchParams)).toEqual({
      order_by: 'volume_usd_24h',
      sort: 'desc',
      detailed: 'true',
      limit: '100',
      liquidity_usd_min: '10000',
    })
  })
})

describe('resolvePool — address-based long-tail path', () => {
  it('keeps a small pinned pool eligible even below the symbol scan minimum', async () => {
    const mint = 'So11111111111111111111111111111111111111112'
    registerToken({ network: 'solana', symbol: 'SOL', address: mint })
    const { calls } = stubFetchRoutes([
      page('small', mint, 'USDC'),
      {
        match: `token_address=${mint}`,
        json: {
          results: [
            {
              id: 'small',
              liquidity_usd: 800,
              volume_usd_24h: 300,
              tokens: [{ id: mint }, { symbol: 'USDC' }],
            },
          ],
        },
      },
    ])
    expect((await resolvePool('SOL-USDC'))?.id).toBe('small')
    const search = new URL(calls[0].url).searchParams
    expect(search.get('order_by')).toBe('liquidity_usd')
    expect(search.has('liquidity_usd_min')).toBe(false)
  })

  it('resolves directly by token address when the base IS an address', async () => {
    const address = '0x532f27101965dd16442E59d40670FaF5eBB142E4'
    const { calls } = stubFetchRoutes([
      page('pool-brett-usdc', address, '0xusdc'),
      {
        match: `token_address=${address}`,
        json: {
          results: [
            {
              id: 'pool-brett-weth',
              chain: 'base',
              dex_name: 'Uniswap',
              volume_usd_24h: 900,
              tokens: [{ symbol: 'BRETT' }, { symbol: 'WETH' }],
            },
            {
              id: 'pool-brett-usdc',
              chain: 'base',
              dex_name: 'Aerodrome',
              volume_usd_24h: 500,
              tokens: [{ symbol: 'BRETT' }, { symbol: 'USDC' }],
            },
          ],
        },
      },
    ])

    const pool = await resolvePool(`${address}-USDC`, 'base')
    // Prefers the pool quoted in the requested currency over the deepest one
    expect(pool?.id).toBe('pool-brett-usdc')
    // Address bases skip the top-pools symbol scan entirely
    expect(calls.some((c) => c.url.includes('liquidity_usd_min'))).toBe(false)
  })

  it('uses the shared token directory pin instead of the symbol scan', async () => {
    registerToken({
      network: 'base',
      symbol: 'BRETT',
      address: '0xccc1',
      decimals: 18,
    })

    const { calls } = stubFetchRoutes([
      page('pool-pinned', '0xusdc', '0xccc1'),
      {
        match: 'token_address=0xccc1',
        json: {
          results: [
            {
              id: 'pool-pinned',
              chain: 'base',
              volume_usd_24h: 100,
              tokens: [{ symbol: 'BRETT' }, { symbol: 'USDC' }],
            },
          ],
        },
      },
    ])

    const pool = await resolvePool('BRETT-USDC', 'base')
    expect(pool?.id).toBe('pool-pinned')
    // Listed first or not, its own page says it is the second coin.
    expect(pool?.leg).toBe('quote')
    expect(calls).toHaveLength(2)
    expect(calls[0].url).toContain('/networks/base/pools/search?')
    expect(calls[0].url).toContain('token_address=0xccc1')
  })

  it('falls back to network-filtered search for unpinned symbols', async () => {
    const { calls } = stubFetchRoutes([
      page('pool-toshi', '0xtoshi', '0xweth'),
      {
        match: 'liquidity_usd_min',
        json: { results: [] }, // symbol scan misses
      },
      {
        match: '/search?query=TOSHI',
        json: {
          tokens: [
            { id: '0xwrong', symbol: 'TOSHI', chain: 'bsc' },
            { id: '0xtoshi', symbol: 'TOSHI', chain: 'base' },
          ],
        },
      },
      {
        match: 'token_address=0xtoshi',
        json: {
          results: [
            {
              id: 'pool-toshi',
              chain: 'base',
              volume_usd_24h: 50,
              tokens: [{ symbol: 'TOSHI' }, { symbol: 'WETH' }],
            },
          ],
        },
      },
    ])

    const pool = await resolvePool('TOSHI-USDC', 'base')
    expect(pool?.id).toBe('pool-toshi')
    expect(calls).toHaveLength(4)
  })
})

describe('resolvePool when the request never got through', () => {
  const mint = 'So11111111111111111111111111111111111111112'

  it('throws, because "no pool" would stop the next provider being asked', async () => {
    // What a browser answers for a host that sends no CORS header.
    globalThis.fetch = mock(async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch
    await expect(resolvePool(`${mint}-USDC`, 'solana')).rejects.toThrow(
      'Failed to fetch',
    )
  })

  it('throws on a refusal, and still reads an empty answer as no pool', async () => {
    globalThis.fetch = mock(
      async () => new Response('slow down', { status: 429 }),
    ) as unknown as typeof fetch
    await expect(resolvePool(`${mint}-USDC`, 'solana')).rejects.toThrow()

    globalThis.fetch = mock(
      async () => new Response(JSON.stringify({ results: [] })),
    ) as unknown as typeof fetch
    expect(await resolvePool(`${mint}-USDC`, 'solana')).toBeNull()
  })
})
