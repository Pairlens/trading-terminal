// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import {
  clearTokenDirectory,
  lookupToken,
} from '@pairlens/market-engine/token-directory'
import {
  clearTokenCaches,
  getTopTokens,
  resolveToken,
  searchTokens,
} from '../token-client'
import { EVM_CHAINS } from '../chains'

const chain = EVM_CHAINS['base']

type Captured = { url: string }

function stubFetch(responseJson: unknown): { calls: Array<Captured> } {
  const calls: Array<Captured> = []
  globalThis.fetch = mock(async (url: unknown) => {
    calls.push({ url: String(url) })
    return new Response(JSON.stringify(responseJson), { status: 200 })
  }) as unknown as typeof fetch
  return { calls }
}

/** Build a GeckoTerminal JSON:API pool page with included token resources. */
function gtPoolPage(
  pools: Array<{ baseId: string; quoteId: string }>,
  tokens: Array<{
    id: string
    address: string
    symbol: string
    name: string
    decimals: number | null
  }>,
) {
  return {
    data: pools.map((p) => ({
      relationships: {
        base_token: { data: { id: p.baseId, type: 'token' } },
        quote_token: { data: { id: p.quoteId, type: 'token' } },
      },
    })),
    included: tokens.map((t) => ({
      id: t.id,
      type: 'token',
      attributes: {
        address: t.address,
        symbol: t.symbol,
        name: t.name,
        decimals: t.decimals,
      },
    })),
  }
}

const realFetch = globalThis.fetch
beforeEach(() => {
  clearTokenCaches()
  clearTokenDirectory()
})
afterEach(() => {
  globalThis.fetch = realFetch
})

describe('searchTokens — network scoping, dedupe, directory pinning', () => {
  it('extracts base tokens, drops other networks, dedupes symbols', async () => {
    stubFetch(
      gtPoolPage(
        [
          { baseId: 'base_0xaaa2', quoteId: 'base_0xweth' },
          { baseId: 'eth_0xaaa1', quoteId: 'eth_0xweth' }, // wrong network
          { baseId: 'base_0xaaa3', quoteId: 'base_0xusdc' }, // colliding symbol
          { baseId: 'base_0xbbb1', quoteId: 'base_0xweth' },
        ],
        [
          {
            id: 'base_0xaaa2',
            address: '0xaaa2',
            symbol: 'PEPE',
            name: 'Pepe Base',
            decimals: 18,
          },
          {
            id: 'eth_0xaaa1',
            address: '0xaaa1',
            symbol: 'PEPE',
            name: 'Pepe',
            decimals: 18,
          },
          {
            id: 'base_0xaaa3',
            address: '0xaaa3',
            symbol: 'PEPE',
            name: 'Fake Pepe',
            decimals: 9,
          },
          {
            id: 'base_0xbbb1',
            address: '0xbbb1',
            symbol: 'WIF',
            name: 'dogwifhat',
            decimals: 6,
          },
        ],
      ),
    )

    const tokens = await searchTokens(chain, 'PEPE')
    expect(tokens.map((t) => t.address)).toEqual(['0xaaa2', '0xbbb1'])
  })

  it('pins searched tokens in the shared directory (first hit wins)', async () => {
    stubFetch(
      gtPoolPage(
        [
          { baseId: 'base_0xaaa2', quoteId: 'base_0xweth' },
          { baseId: 'base_0xaaa3', quoteId: 'base_0xusdc' },
        ],
        [
          {
            id: 'base_0xaaa2',
            address: '0xaaa2',
            symbol: 'PEPE',
            name: 'Pepe Base',
            decimals: 18,
          },
          {
            id: 'base_0xaaa3',
            address: '0xaaa3',
            symbol: 'PEPE',
            name: 'Fake Pepe',
            decimals: 9,
          },
        ],
      ),
    )

    await searchTokens(chain, 'PEPE')
    expect(lookupToken('base', 'pepe')?.address).toBe('0xaaa2')
  })
})

describe('getTopTokens — pool extraction + registration', () => {
  it('extracts unique base tokens from top pools and registers them', async () => {
    const { calls } = stubFetch(
      gtPoolPage(
        [
          { baseId: 'base_0xweth', quoteId: 'base_0xusdc' },
          { baseId: 'base_0xccc1', quoteId: 'base_0xweth' },
          { baseId: 'base_0xweth', quoteId: 'base_0xusdt' }, // dup base
        ],
        [
          {
            id: 'base_0xweth',
            address: '0xweth',
            symbol: 'WETH',
            name: 'Wrapped Ether',
            decimals: 18,
          },
          {
            id: 'base_0xusdc',
            address: '0xusdc',
            symbol: 'USDC',
            name: 'USD Coin',
            decimals: 6,
          },
          {
            id: 'base_0xccc1',
            address: '0xccc1',
            symbol: 'BRETT',
            name: 'Brett',
            decimals: 18,
          },
        ],
      ),
    )

    const tokens = await getTopTokens(chain)
    expect(tokens.map((t) => t.symbol)).toEqual(['WETH', 'BRETT'])
    expect(lookupToken('base', 'BRETT')?.address).toBe('0xccc1')
    expect(calls[0].url).toContain('/networks/base/pools?')
  })
})

describe('resolveToken — shortcuts and fallbacks', () => {
  it('resolves the chain quote token without a network call', async () => {
    const { calls } = stubFetch({})
    const token = await resolveToken(chain, 'USDC')
    expect(token?.address).toBe(chain.quote.address)
    expect(token?.decimals).toBe(chain.quote.decimals)
    expect(calls).toHaveLength(0)
  })

  it('resolves wrapped native without a network call', async () => {
    const { calls } = stubFetch({})
    const token = await resolveToken(chain, 'WETH')
    expect(token?.address).toBe(chain.wrappedNativeAddress)
    expect(calls).toHaveLength(0)
  })

  it('resolves a contract address via the token endpoint and pins it', async () => {
    const address = '0x532f27101965dd16442E59d40670FaF5eBB142E4'
    stubFetch({
      data: {
        id: `base_${address.toLowerCase()}`,
        attributes: {
          address: address.toLowerCase(),
          symbol: 'BRETT',
          name: 'Brett',
          decimals: 18,
        },
      },
    })

    const token = await resolveToken(chain, address)
    expect(token?.symbol).toBe('BRETT')
    expect(lookupToken('base', 'BRETT')?.address).toBe(address.toLowerCase())
  })

  // Asked for "BNB" on BNB Chain, where the coin is WBNB, the search answers
  // with BNBTiger first. It was bought.
  it('answers a name the chain does not have with nothing, not with the closest coin', async () => {
    stubFetch(
      gtPoolPage(
        [{ baseId: 'base_0xaidoge', quoteId: 'base_0xusdc' }],
        [
          {
            id: 'base_0xaidoge',
            address: '0xaidoge',
            symbol: 'AIDOGE',
            name: 'ArbDoge AI',
            decimals: 6,
          },
        ],
      ),
    )
    expect(await resolveToken(chain, 'DOGE')).toBeNull()
  })

  // A pool names what it is paid in by ticker, so this needs no odd chart: open
  // a fake USDT, sell a coin from a USDT pool, get paid in the fake.
  it.each(
    Object.values(EVM_CHAINS).flatMap((config) =>
      [config.quote, ...config.payTokens].map(
        ({ symbol, address }) => [symbol, config.market, address] as const,
      ),
    ),
  )(
    'does not let a token called %s on %s become it',
    async (symbol, market, real) => {
      const config = EVM_CHAINS[market]
      const fake = '0x532f27101965dd16442E59d40670FaF5eBB142E4'
      stubFetch({
        data: {
          id: `${config.geckoNetwork}_${fake.toLowerCase()}`,
          attributes: { address: fake, symbol, name: symbol, decimals: 18 },
        },
      })

      // Opened by its address it is still the token somebody asked for.
      expect((await resolveToken(config, fake))?.address).toBe(fake)
      expect(lookupToken(market, symbol)).toBeNull()
      expect((await resolveToken(config, symbol))?.address).toBe(real)
      expect((await resolveToken(config, real))?.symbol).toBe(symbol)
    },
  )

  // Pools can be paid in the coin itself, and then they name it like this.
  it.each(
    Object.values(EVM_CHAINS).map(
      (config) => [config.nativeSymbol, config.market] as const,
    ),
  )(
    'does not let a token called %s on %s become it',
    async (symbol, market) => {
      const config = EVM_CHAINS[market]
      const fake = '0x532f27101965dd16442E59d40670FaF5eBB142E4'
      stubFetch({
        data: {
          id: `${config.geckoNetwork}_${fake.toLowerCase()}`,
          attributes: { address: fake, symbol, name: symbol, decimals: 18 },
        },
      })

      expect((await resolveToken(config, fake))?.address).toBe(fake)
      expect(lookupToken(market, symbol)).toBeNull()
      expect(await resolveToken(config, symbol)).toBeNull()
    },
  )
})
