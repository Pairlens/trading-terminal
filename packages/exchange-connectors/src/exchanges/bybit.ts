// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * ByBit, for coins. Its futures are in `bybit-futures.ts`.
 * Written from https://bybit-exchange.github.io/docs/v5/intro
 *
 * What is not obvious about it:
 * - Somebody in the European Economic Area gets ByBit EU, which is a company
 *   of its own: other pairs, other prices, other accounts, and no futures.
 * - Everybody shares one test network, Europeans too. It is not what ByBit
 *   calls demo trading, whose keys are others.
 * - The stream of a price says nothing about the best bid and ask. Those come
 *   from a book of one level.
 * - A request for several streams is refused as a whole when one of them does
 *   not exist, so each one is asked for by itself.
 * - It has a candle for every minute, and a stream that is quiet when nothing
 *   trades.
 * - It answers no address in the US, whoever asks.
 */

import { accountSocket, bybitAccount } from './bybit-account'
import { get, plain, priceSocket, reads } from './bybit-shared'
import type { ExchangeFile } from '../format'
import type { Market } from '../types'

type BybitPair = {
  symbol: string
  baseCoin: string
  quoteCoin: string
  status: string
  lotSizeFilter: {
    /** The step, although it is called a precision. */
    basePrecision: string
    minOrderQty: string
    maxLimitOrderQty: string
    minOrderAmt: string
  }
  priceFilter: { tickSize: string }
}

const market = ({ lotSizeFilter: size, ...raw }: BybitPair): Market => ({
  id: raw.symbol,
  kind: 'spot',
  base: raw.baseCoin,
  quote: raw.quoteCoin,
  open: raw.status === 'Trading',
  price: { step: plain(raw.priceFilter.tickSize) },
  size: {
    step: plain(size.basePrecision),
    min: plain(size.minOrderQty),
    max: plain(size.maxLimitOrderQty),
    minWorth: plain(size.minOrderAmt),
  },
  contractSize: 1,
})

export const bybit: ExchangeFile = {
  ...reads('spot'),
  id: 'bybit',
  name: 'ByBit',
  kinds: ['spot'],
  sockets: {
    prices: priceSocket('spot'),
    account: accountSocket('spot'),
  },
  markets: () => [
    get('/market/instruments-info', { category: 'spot' }, ({ list }) =>
      list.map(market),
    ),
  ],
  guess: (base, quote, settle) =>
    settle
      ? null
      : {
          id: `${base}${quote}`,
          kind: 'spot',
          base,
          quote,
          open: true,
          price: {},
          size: { step: '1' },
          contractSize: 1,
        },
  account: bybitAccount('spot'),
}
