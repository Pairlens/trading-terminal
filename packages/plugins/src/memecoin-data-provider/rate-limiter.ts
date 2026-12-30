// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Paced doors for the two keyless hosts this provider reads.
 *
 * Both budgets are metered per IP, which is the quiet advantage of doing this
 * in the client at all: every user's browser spends its own allowance, so the
 * board scales with users instead of competing with them for one server's
 * quota. What it does NOT excuse is a burst — one board opening fires four
 * column reads in the same tick, and an unspaced burst is what trips a free
 * tier long before the per-minute number does.
 *
 * The sliding-window algorithm comes from `@pairlens/market-engine`, same as
 * the DEX providers. What lives here is the budget per host and the provider
 * names users read in a throttle notice.
 */
import { restFetch } from '@pairlens/market-engine/http'
import { providerThrottleFromResponse } from '@pairlens/market-engine/errors'
import { noteProviderThrottled } from '@pairlens/market-engine/provider-throttle'
import { createRequestLimiter } from '@pairlens/market-engine/request-limiter'
import type { RequestLimiter } from '@pairlens/market-engine/request-limiter'

/** Provider ids in the shared throttle registry, and the labels users read. */
export const JUPITER_PROVIDER = 'Jupiter'
export const COINGECKO_PROVIDER = 'CoinGecko'

/**
 * Jupiter's keyless tier. The published figure for the token endpoints is
 * around 60 a minute per IP; 40 leaves room for the swap-route calls the
 * Jupiter CONNECTOR makes on the same IP while a memecoin board is open, which
 * is not a hypothetical: the board's whole point is to reach a swap ticket.
 */
export const JUPITER_CAPACITY = 40
export const JUPITER_WINDOW_MS = 60_000

/**
 * CoinGecko's free public tier is the tightest budget in the terminal, in the
 * region of 10 a minute and enforced harshly. It funds exactly one read here
 * (the Legendary column, refreshed on the order of minutes), so the budget is
 * set to what that costs plus headroom, and the spacing matters more than the
 * capacity.
 */
export const COINGECKO_CAPACITY = 6
export const COINGECKO_WINDOW_MS = 60_000

export const jupiterLimiter = createRequestLimiter({
  capacity: JUPITER_CAPACITY,
  windowMs: JUPITER_WINDOW_MS,
})

export const coingeckoLimiter = createRequestLimiter({
  capacity: COINGECKO_CAPACITY,
  windowMs: COINGECKO_WINDOW_MS,
})

/**
 * How long a host may take over one answer, body included.
 *
 * The desktop app has no limit of its own: a request that is lost while a
 * laptop changes networks stays open there for good, where a browser gives up.
 * New, Graduating and Graduated share one request, and nobody asks again while
 * it is open, so one that never ended stopped all three until a restart.
 *
 * CoinGecko gets longer, because its list of contracts is over a megabyte.
 */
const JUPITER_TIME_LIMIT_MS = 20_000
const COINGECKO_TIME_LIMIT_MS = 60_000

/**
 * Runs a read and gives up on it when the time is over.
 *
 * It aborts the request AND stops waiting. The abort alone is not enough: it
 * only ends a request that whoever carries it still listens for.
 */
async function withinTime<T>(
  limitMs: number,
  provider: string,
  read: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          `${provider} did not answer within ${limitMs / 1000} seconds`,
        ),
      )
      abort.abort()
    }, limitMs)
  })
  try {
    return await Promise.race([read(abort.signal), tooLate])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * `restFetch` with a budget in front of it, a time limit on it and 429/5xx
 * classified.
 *
 * Throwing rather than returning the response, exactly as in the DEX
 * providers: past this point there is no status a caller both can and should
 * interpret, and a throttle raised as a typed error reaches the terminal as a
 * retryable message instead of an empty column. An empty column is the failure
 * mode that matters here, because "no tokens graduated" is a sentence a
 * memecoin trader will believe.
 */
export function createLimitedFetch(
  limiter: RequestLimiter,
  provider: string,
  timeLimitMs: number,
): (url: string, init?: Omit<RequestInit, 'signal'>) => Promise<Response> {
  return async (url, init) => {
    // The wait for a place in the budget is ours and does not count.
    await limiter.acquire()
    return withinTime(timeLimitMs, provider, async (signal) => {
      const res = await restFetch(url, { ...init, signal })
      const throttled = providerThrottleFromResponse(res, provider)
      if (throttled) {
        limiter.cooldown(throttled.retryAfterMs)
        noteProviderThrottled(provider, throttled.retryAfterMs)
        throw throttled
      }
      // The whole body is read in here, because an answer can also stop halfway.
      const body = await res.arrayBuffer()
      return new Response(body.byteLength > 0 ? body : null, {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers,
      })
    })
  }
}

export const jupiterFetch = createLimitedFetch(
  jupiterLimiter,
  JUPITER_PROVIDER,
  JUPITER_TIME_LIMIT_MS,
)
export const coingeckoFetch = createLimitedFetch(
  coingeckoLimiter,
  COINGECKO_PROVIDER,
  COINGECKO_TIME_LIMIT_MS,
)
