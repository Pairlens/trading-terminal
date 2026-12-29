// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where something trades here, when all there is is its name.
 *
 * A model says BTC-USDT and a report says "Bitcoin (BTC)", and neither says on
 * which exchange. The one in use is the answer when it lists it, and one that
 * does when not. A stock exchange is never asked for a coin, nor the other way
 * round: BTC is a share of a fund there, and its price is not bitcoin's.
 */
import { marketServesClass } from '@pairlens/shared/market-ref'
import type { MarketRefContext } from './resolve'
import {
  getLocalInstrumentIndex,
  getSymbolListings,
} from '@/lib/instruments/local-index'
import { resolveVenueForClass } from '@/lib/market-ref/resolve'
import { isDexPairKey, isNftPairKey, isPerpPairKey } from '@/lib/pairs'
import { companyName } from '@/lib/research/companies'
import { coinKind, isFund } from '@/lib/research/kinds'

type Place = { market: string; pair: string }

/** What a coin is priced in here, the first one that is listed. */
const PRICED_IN = ['USDT', 'USDC', 'USD', 'EUR']

/** The other half of a pair of coins. Anything else is not such a pair. */
const MONEY = new Set([
  ...PRICED_IN,
  ...['GBP', 'BRL', 'TRY', 'SGD', 'KRW', 'JPY', 'AUD', 'CHF', 'DAI', 'FDUSD'],
  ...['EURC', 'USD1', 'BTC', 'ETH', 'BNB'],
])

export const listedOn = (pair: string): Array<string> => {
  const listings = getSymbolListings(pair)
  return listings ? [...listings.local, ...listings.snapshot] : []
}

/** Whether a pair nobody here lists is one that nobody lists. */
export const everyExchangeIsKnown = (): boolean =>
  getLocalInstrumentIndex()?.snapshotBuiltAt != null

/** A coin by its symbol alone. Null where nobody here is known to have it. */
export function coinAt(
  symbol: string,
  context: MarketRefContext,
): Place | null {
  const listed = PRICED_IN.flatMap((quote) => {
    const pair = `${symbol}-${quote}`
    const on = listedOn(pair)
    return on.length > 0 ? [{ pair, on }] : []
  })
  // Nobody can say who lists it: the list of every exchange is not here yet,
  // or never comes, without the App Server. The large ones are everywhere.
  if (listed.length === 0 && !everyExchangeIsKnown()) {
    const market =
      coinKind(symbol) === 'coin' ? null : resolveVenueForClass('spot', context)
    return market ? { pair: `${symbol}-USDT`, market } : null
  }
  const chosen = listed.find(({ on }) => on.includes(context.preferred))
  for (const { pair, on } of chosen ? [chosen, ...listed] : listed) {
    const market = resolveVenueForClass('spot', { ...context, listedOn: on })
    if (market && on.includes(market)) return { pair, market }
  }
  return null
}

type Kind = 'spot' | 'perp' | 'stocks'

/** What a pair is, for sure. Null where the same letters could be another one. */
export function surelyA(pair: string): Kind | null {
  if (isDexPairKey(pair) || isNftPairKey(pair)) return null
  if (isPerpPairKey(pair)) return 'perp'
  const [base, quote, ...rest] = pair.split('-')
  // The outcome of an event is written with dashes as well: AOC-YES.
  if (quote !== undefined)
    return base && rest.length === 0 && MONEY.has(quote) ? 'spot' : null
  // CAT is a coin too, and Caterpillar before that.
  if (companyName(base)) return 'stocks'
  if (coinKind(base) !== 'coin') return isFund(base) ? null : 'spot'
  return isFund(base) ? 'stocks' : null
}

/** What a pair is by the way it is written. A few letters alone are a share. */
const kindOf = (pair: string): Kind | null =>
  surelyA(pair) ?? (/^[A-Z]{1,5}(?:\.[A-Z])?$/.test(pair) ? 'stocks' : null)

/**
 * Where a pair is read that nobody named an exchange for: on the first one in
 * use that trades things of its kind and lists it. Null when nothing connected
 * does, and when nobody can tell what kind it is.
 */
export function pairAt(
  pair: string,
  {
    markets,
    inUse,
  }: {
    markets: MarketRefContext['markets']
    /** The nearest first: the one on screen, then the one they last charted. */
    inUse: ReadonlyArray<string | null | undefined>
  },
): Place | null {
  const kind = kindOf(pair)
  if (!kind) return null
  const preferred = inUse.find((one) =>
    markets.some(
      ({ value, assetClasses }) =>
        value === one && marketServesClass(assetClasses, kind),
    ),
  )
  const context = { markets, preferred: preferred ?? '' }
  if (kind === 'spot' && !pair.includes('-')) return coinAt(pair, context)
  const market = resolveVenueForClass(kind, {
    ...context,
    listedOn: kind === 'stocks' ? undefined : listedOn(pair),
  })
  return market ? { pair, market } : null
}
