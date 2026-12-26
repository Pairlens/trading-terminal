// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A service that is busy has not said no.
 *
 * Jupiter, KyberSwap and GeckoTerminal are free and limited per address, so a
 * busy board runs into them. Their 429 read as "no route for this pair" and as
 * "cannot resolve pair", which is what a pair nobody can swap looks like.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { resetProviderThrottles } from '@pairlens/market-engine/provider-throttle'

import {
  createEvmDexConnectorPlugin,
  ethereumDexConnectorManifest,
} from '../evm-dex-connector'
import { clearTokenCaches } from '../evm-dex-connector/token-client'
import {
  createJupiterDexConnectorPlugin,
  jupiterDexConnectorManifest,
} from '../jupiter-dex-connector'
import { clearTokenCache } from '../jupiter-dex-connector/token-registry'
import { statedOrder } from '../test-utils/order'

const realFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = realFetch
  resetProviderThrottles()
  clearTokenCaches()
  clearTokenCache()
})

const UNKNOWN = '0x5f98805a4e8be255a32880fdec7f6728c6568ba0'

const VENUES = [
  {
    market: 'jupiter',
    make: () => createJupiterDexConnectorPlugin(jupiterDexConnectorManifest),
    router: 'Jupiter',
    known: 'SOL-USDC',
    tokens: 'Jupiter',
    unknown: 'WIF-USDC',
    address: 'GVweUCKW5R9xtpgfVUGcehZ7V1ymnKBpnMmUdtAmvoFx',
  },
  {
    market: 'ethereum',
    make: () => createEvmDexConnectorPlugin(ethereumDexConnectorManifest),
    router: 'KyberSwap',
    known: 'WETH-USDC',
    tokens: 'GeckoTerminal',
    unknown: `${UNKNOWN}-USDC`,
    address: '0x52908400098527886E0F7030069857D2E4169EE7',
  },
]

for (const venue of VENUES) {
  describe(venue.market, () => {
    async function ask(params: Record<string, unknown>) {
      const plugin = venue.make()
      let keys = 0
      await plugin.initialize?.({
        walletId: 'w1',
        address: venue.address,
        getPrivateKey: async () => {
          keys++
          return null
        },
      })
      const answer = await plugin
        .execute({
          capability: 'trading:orders',
          params: statedOrder(plugin, { side: 'sell', size: '1', ...params }),
          context: {
            pair: String(params['pair']),
            market: venue.market,
            timeframe: '',
            mode: 'live',
            country: 'ES',
          },
        })
        .then(
          (value) => ({ value, error: null }),
          (error: Error) => ({ value: undefined, error: error.message }),
        )
      return { ...answer, keys }
    }

    function answerWith(status: number) {
      globalThis.fetch = (async () =>
        new Response('{}', { status })) as unknown as typeof fetch
    }

    it('says who is busy instead of "no route"', async () => {
      answerWith(429)
      const { error } = await ask({ action: 'quote', pair: venue.known })
      expect(error).toStartWith(`${venue.router} is rate limiting`)
    })

    it('says who did not answer about a token', async () => {
      answerWith(503)
      const { error } = await ask({ action: 'quote', pair: venue.unknown })
      expect(error).toStartWith(`${venue.tokens} is temporarily unavailable`)
    })

    it('still says "no route" when there is none', async () => {
      answerWith(400)
      const { value, error } = await ask({ action: 'quote', pair: venue.known })
      expect({ value, error }).toEqual({ value: null, error: null })
    })

    for (const type of ['market', 'limit']) {
      it(`tells a ${type} order that nothing was sent`, async () => {
        globalThis.fetch = (async () => {
          // How the desktop app reports a request that never got through.
          throw 'error sending request for url'
        }) as unknown as typeof fetch
        const { value, keys } = await ask({
          type,
          ...(type === 'limit' ? { price: '2' } : {}),
          pair: venue.unknown,
        })
        expect(value).toEqual({
          success: false,
          error: `${venue.tokens} did not answer, so nothing was sent. Try again in a moment.`,
        })
        expect(keys).toBe(0)
      })
    }
  })
}
