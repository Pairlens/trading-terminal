// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the exchanges of our own library list, kept on the device: so the next
 * start does not wait for it, and so search knows what there is.
 *
 * It lies where ccxt's lists lie, in the same shape, with the library's own
 * market next to it and the address it came from. A list ccxt left there has
 * neither, and counts as no list.
 * The other way round does not work: ccxt cannot place an order with a list of
 * ours. An exchange that goes back to it needs a higher schema version there.
 *
 * Search reads this on the way to the first screen, so nothing here may need
 * code that runs an exchange: `listings-graph.test.ts` holds that.
 */

import {
  readCcxtKv,
  spotMarketsCacheKey,
  writeCcxtKv,
} from '../ccxt-connector/markets'
import { futuresMarketsCacheKey } from '../ccxt-futures-connector/listings'
import type { KeptMarkets, Market } from '@pairlens/fast-exchange-connectors'

/** What a list is of. Outcomes are too many for one, and are looked up. */
export type Kind = 'spot' | 'perp'

export type MarketsStorage = {
  read: (exchange: string, kind: Kind) => Promise<KeptMarkets | null>
  write: (exchange: string, kind: Kind, kept: KeptMarkets) => Promise<void>
}

const placeOf = (exchange: string, kind: Kind): string =>
  kind === 'spot'
    ? spotMarketsCacheKey(exchange)
    : futuresMarketsCacheKey(exchange)

/**
 * `BTC-USDT` for coins, and `BTC-USDT-USDT` for a perpetual: with what it is
 * settled in, or it would be a spot pair. An outcome has one name and no quote.
 */
export function pairOf({ kind, base, quote, settle }: Market): string {
  if (kind === 'outcome') return base.toUpperCase()
  const parts = kind === 'spot' ? [base, quote] : [base, quote, settle ?? quote]
  return parts.join('-').toUpperCase()
}

const row = (market: Market) => {
  const [base, quote, settle] = pairOf(market).split('-')
  return {
    id: market.id,
    symbol: `${base}/${quote}${settle ? `:${settle}` : ''}`,
    base,
    quote,
    ...(settle ? { settle, contractSize: market.contractSize } : {}),
    active: market.open,
    market,
  }
}

export const deviceStorage: MarketsStorage = {
  read: async (exchange, kind) => {
    const kept = (await readCcxtKv(placeOf(exchange, kind))) as {
      savedAt?: number
      from?: string
      markets?: Array<{ market?: Market }>
    } | null
    const list = kept?.markets?.flatMap(({ market }) => market ?? [])
    return kept?.from && list && list.length > 0
      ? { list, at: kept.savedAt ?? 0, from: kept.from }
      : null
  },
  write: (exchange, kind, { list, at, from }) =>
    writeCcxtKv(placeOf(exchange, kind), {
      savedAt: at,
      from,
      markets: list.map(row),
    }),
}
