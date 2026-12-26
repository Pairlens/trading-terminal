// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Prices the terminal already has, read without opening anything.
 *
 * The market data provider keeps the latest frame of every stream that is
 * running. The risk guard and the bot runtime read those frames, so sizing an
 * order never adds a subscription or per-tick work of its own.
 */
import { normalizePairKey } from './pairs'
import { USD_PEGGED } from './risk/position-size'

/** Every running stream by its key, `ticker:{market}:{pair}` among them. */
export type CachedStreams = ReadonlyMap<string, { cached: unknown }>

function tickerLastFromCache(cached: unknown): number | null {
  const last = (cached as { ticker?: { last?: number } } | undefined)?.ticker
    ?.last
  return typeof last === 'number' && Number.isFinite(last) && last > 0
    ? last
    : null
}

/** What one pair's last price says about a currency's price in USD. */
export function addPriceUsd(
  prices: Map<string, number>,
  pair: string,
  last: number,
): void {
  const [base, quote] = pair.toUpperCase().split('-')
  if (!base || !quote || !(last > 0)) return
  if (USD_PEGGED.has(quote)) {
    if (!prices.has(base)) prices.set(base, last)
  } else if (USD_PEGGED.has(base)) {
    // Inverted pairs (e.g. USDT-EUR) price the quote currency in USD.
    if (!prices.has(quote)) prices.set(quote, 1 / last)
  }
}

/** A currency to USD price map from every cached ticker snapshot. */
export function collectPricesUsd(streams: CachedStreams): Map<string, number> {
  const prices = new Map<string, number>()
  for (const [key, entry] of streams) {
    if (!key.startsWith('ticker:')) continue
    const pair = key.split(':')[2]
    if (!pair) continue
    const last = tickerLastFromCache(entry.cached)
    if (last != null) addPriceUsd(prices, pair, last)
  }
  return prices
}

/** Latest cached last price for one (market, pair) ticker stream, if any. */
export function cachedLastPrice(
  streams: CachedStreams,
  market: string,
  pair: string,
): number | null {
  const entry = streams.get(`ticker:${market}:${normalizePairKey(pair)}`)
  return entry ? tickerLastFromCache(entry.cached) : null
}
