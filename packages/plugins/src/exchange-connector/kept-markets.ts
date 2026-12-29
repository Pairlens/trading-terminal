// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the exchanges of our own library list, kept on the device: so the next
 * start does not wait for it, and so search knows which contracts there are.
 *
 * It lies where the lists of the other futures exchanges lie, in the same
 * shape, with the library's own market next to it. Search reads it on the way
 * to the first screen, so nothing here may need code that runs an exchange:
 * `ccxt-futures-connector/__tests__/listings-graph.test.ts` holds that.
 */

import { readCcxtKv, writeCcxtKv } from '../ccxt-connector/markets'
import type { Market } from '@pairlens/fast-exchange-connectors'

export type KeptMarkets = { list: Array<Market>; at: number }

export type MarketsStorage = {
  read: (exchange: string) => Promise<KeptMarkets | null>
  write: (exchange: string, kept: KeptMarkets) => Promise<void>
}

/** The same address the other futures lists use. */
export const perpListKey = (exchange: string) => `${exchange}:swap:v1`

/** `BTC-USDC-USDC`: with what it is settled in, or it would be a spot pair. */
export const perpPair = ({ base, quote, settle }: Market): string =>
  [base, quote, settle ?? quote].join('-').toUpperCase()

const row = (market: Market) => {
  const [base, quote, settle] = perpPair(market).split('-')
  return {
    id: market.id,
    symbol: `${base}/${quote}:${settle}`,
    base,
    quote,
    settle,
    active: market.open,
    contractSize: market.contractSize,
    market,
  }
}

export const deviceStorage: MarketsStorage = {
  read: async (exchange) => {
    const kept = (await readCcxtKv(perpListKey(exchange))) as {
      savedAt?: number
      markets?: Array<{ market?: Market }>
    } | null
    const list = kept?.markets?.flatMap(({ market }) => market ?? [])
    return list && list.length > 0 ? { list, at: kept?.savedAt ?? 0 } : null
  },
  write: (exchange, { list, at }) =>
    writeCcxtKv(perpListKey(exchange), { savedAt: at, markets: list.map(row) }),
}
