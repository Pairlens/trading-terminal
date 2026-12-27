// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Deribit's public book, the part of it that says what options cost.
 *
 * Two addresses, no key, and an `access-control-allow-origin` that reflects
 * whoever asks, so the browser build reads it like the desktop app does.
 *
 * One request carries every contract of a coin (about 700 for BTC, 400 kB
 * before compression), which is why an answer is kept for five minutes and
 * shared by every panel that asks for the same coin.
 */
import { restFetch } from '@pairlens/market-engine/http'
import { providerThrottleFromResponse } from '@pairlens/market-engine/errors'
import { noteProviderThrottled } from '@pairlens/market-engine/provider-throttle'
import { createRequestLimiter } from '@pairlens/market-engine/request-limiter'

export const DERIBIT_PROVIDER = 'Deribit'
export const API_BASE = 'https://www.deribit.com/api/v2/public'

/** Deribit allows about 20 keyless requests a second. We need a few a minute. */
const limiter = createRequestLimiter({ capacity: 30, windowMs: 60_000 })

/** One contract, as `get_book_summary_by_currency` lists it. */
export type RawOption = {
  /** `BTC-29JAN27-90000-C`, `SOL_USDC-26MAR27-78-C`, `XRP_USDC-1JAN27-2d15-P`. */
  instrument_name: string
  /** Implied volatility at the mark price, a year, in percent. */
  mark_iv?: number | null
  /** In coins, both sides counted once. */
  open_interest?: number | null
  /** What the future of the same day trades at. */
  underlying_price?: number | null
}

/** `[ts, open, high, low, close]` */
export type RawVolatility = [number, number, number, number, number]

async function ask<T>(path: string): Promise<T> {
  await limiter.acquire()
  const res = await restFetch(`${API_BASE}/${path}`)
  const throttled = providerThrottleFromResponse(res, DERIBIT_PROVIDER)
  if (throttled) {
    limiter.cooldown(throttled.retryAfterMs)
    noteProviderThrottled(DERIBIT_PROVIDER, throttled.retryAfterMs)
    throw throttled
  }
  if (!res.ok) {
    throw new Error(`Deribit answered ${res.status} for ${path.split('?')[0]}`)
  }
  const body = (await res.json()) as { result?: T }
  if (body.result === undefined) {
    throw new Error(`Deribit sent no result for ${path.split('?')[0]}`)
  }
  return body.result
}

/** Every option of a currency: `BTC`, `ETH`, or `USDC` for all the others. */
export function fetchOptions(currency: string): Promise<Array<RawOption>> {
  return ask(`get_book_summary_by_currency?currency=${currency}&kind=option`)
}

/** Deribit's own volatility index, twice a day. BTC and ETH have one. */
export async function fetchVolatility(
  currency: string,
  from: number,
  to: number,
): Promise<Array<RawVolatility>> {
  const { data } = await ask<{ data?: Array<RawVolatility> }>(
    `get_volatility_index_data?currency=${currency}&start_timestamp=${from}&end_timestamp=${to}&resolution=43200`,
  )
  return data ?? []
}
