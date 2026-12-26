// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the assistant's "buy 1000 DOGE" becomes at a venue that counts
 * contracts. The numbers are OKX's own: one DOGE contract is 1000 DOGE, one
 * BTC contract is 0.01 BTC.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import {
  defaultFuturesMarketsStorage,
  futuresMarketsCacheKey,
} from '@pairlens/plugins/ccxt-futures-connector/listings'

import { contractsForBase, warmContractSizes } from '../contract-size'

const seed = (base: string, contractSize: number) => ({
  id: `${base}-USDT-SWAP`,
  symbol: `${base}/USDT:USDT`,
  base,
  quote: 'USDT',
  settle: 'USDT',
  active: true,
  contractSize,
})

const store = (markets: Array<ReturnType<typeof seed>>) =>
  defaultFuturesMarketsStorage().set(futuresMarketsCacheKey('okx'), {
    savedAt: Date.now(),
    markets: markets as never,
  })

// Every test file shares this cache, and discovery lists what is in it. The
// sizes read from it are kept as well, so another file's have to be replaced.
beforeAll(async () => {
  await store([seed('BTC', 0.01), seed('DOGE', 1000)])
  await warmContractSizes()
})
afterAll(() => store([]))

describe('contractsForBase', () => {
  test('a perp order goes out in contracts', async () => {
    expect(
      await contractsForBase('okx-futures', 'DOGE-USDT-USDT', 1000),
    ).toEqual({ contracts: '1', contractSize: 1000 })
    expect(
      await contractsForBase('okx-futures', 'BTC-USDT-USDT', 0.07),
    ).toEqual({
      contracts: '7',
      contractSize: 0.01,
    })
  })

  test('an unknown contract is refused, never taken for one coin', async () => {
    expect(await contractsForBase('okx-futures', 'XYZ-USDT-USDT', 5)).toBeNull()
    expect(
      await contractsForBase('kucoin-futures', 'XYZ-USDT-USDT', 5),
    ).toBeNull()
  })
})
