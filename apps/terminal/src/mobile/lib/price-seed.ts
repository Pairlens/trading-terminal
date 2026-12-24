// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The price of the row that was just pressed.
 *
 * Opening a market from a list starts its stream, and for the half second
 * before the venue answers the chart would show a dash where the list had a
 * number. The row leaves its own here on the way out, so the price that walks
 * from the row to the top of the chart is still a price when it arrives.
 */
export type PriceSeed = { price: number; change: number | null }

/** Older than this, a price from a list is not "the last one" any more. */
const GOOD_FOR_MS = 20_000

let seed: ({ key: string; at: number } & PriceSeed) | null = null

const keyOf = (market: string, pair: string) => `${market}:${pair}`

export function leavePrice(
  market: string,
  pair: string,
  price: number | null | undefined,
  change: number | null | undefined,
): void {
  if (price == null || !Number.isFinite(price)) return
  seed = {
    key: keyOf(market, pair),
    at: Date.now(),
    price,
    change: change ?? null,
  }
}

export function leftPrice(
  market: string,
  pair: string,
  now = Date.now(),
): PriceSeed | null {
  if (!seed || seed.key !== keyOf(market, pair)) return null
  return now - seed.at < GOOD_FOR_MS ? seed : null
}
