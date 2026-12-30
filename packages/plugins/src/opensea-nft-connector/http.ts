// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The one way this connector talks to OpenSea.
 *
 * Three things it owns that the rest of the package must not duplicate.
 *
 * **The budget.** A free OpenSea key allows 600 reads an hour, which is tight
 * for a board that can have eight panes open on one collection. It has no limit
 * by the second: sixty reads in the same moment were all answered within half of
 * one. So what is counted is the hour, 500 of the 600, because another window
 * spends from the same key.
 *
 * The short window is a fuse and not a pace. It was twenty reads per five
 * seconds until December 2026, and the first page of Discovery needs forty: the
 * ranking, its figures and a history per card. The twenty-first of them was
 * always Quirkies, which stood empty for four seconds with every card behind it
 * while OpenSea was answering in a tenth of one. It has to be wider than
 * anything somebody can open, and only stop a loop.
 *
 * A board's steady state, four 20s pollers plus a 90s candle poller, is above
 * 500 an hour on its own. So a read that was answered minutes ago and is asked
 * again may only spend part of the hour, and waits when that is gone: a stale
 * number for a while. What was not on screen before never stands behind those.
 * When the whole hour is spent, somebody who opens a page is told so, which
 * beats a page that loads forever.
 *
 * The live surface does not come through here at all, which is what makes the
 * budget workable: OpenSea's stream is a WebSocket whose events are documented
 * as not counting against the REST limit, so REST is for snapshots and backfill
 * only.
 *
 * **The refusal.** A rate limit is not an empty collection, and the difference
 * has to survive all the way to the pane. A 429 becomes a typed
 * `ProviderThrottledError`, which the plugin manager re-throws unwrapped and
 * the hooks retry with the provider's own advice; anything else that fails
 * throws a plain error, which makes the manager walk to the next provider. What
 * this module must never do is return null on a failure, because null is an
 * ANSWER: it says the collection has nothing, and the board draws that.
 *
 * **The retry on a dead key.** A 401 is the one failure with a recovery that
 * does not need the user, because `./auth` can mint a free-tier key on demand.
 * So a rejected key is retired there and the request is made again once with
 * its replacement. Only when that comes back empty does the typed
 * `MissingKeyError` reach a pane, which is why that error now means "OpenSea
 * would not issue us one either" rather than merely "you have not pasted one".
 */
import {
  ProviderThrottledError,
  isProviderThrottledError,
  providerThrottleFromNetworkError,
  providerThrottleFromResponse,
} from '@pairlens/market-engine/errors'
import { restFetch } from '@pairlens/market-engine/http'
import { createRequestLimiter } from '@pairlens/market-engine/request-limiter'

import { replaceRejectedKey } from './auth'
import { OPENSEA_API_BASE } from './endpoints'

export const OPENSEA_PROVIDER = 'opensea'

export { OPENSEA_API_BASE }

/** Reads an hour, against the 600 a free key is metered at. */
export const HOURLY_BUDGET = 500

/** How many of them may go to panels that keep themselves fresh. */
export const REFRESH_BUDGET = 300

/** Reads that may leave at once. See the header: it is a fuse. */
export const BURST_BUDGET = 120

const HOUR_MS = 3_600_000
const BURST_WINDOW_MS = 5_000

/** A panel asks again after five minutes at most, all but the histories. */
const AGAIN_MS = 6 * 60_000

/** Longer than this nobody looks at an empty panel without being told why. */
const PATIENCE_MS = 60_000

/** How long one read may take. */
const TIMEOUT_MS = 15_000

export type OpenSeaBudget = {
  /**
   * Resolves when a read may leave. `again` is for one that only brings
   * something on screen up to date. Any other rejects with a throttle when it
   * would have to wait longer than a minute.
   */
  acquire: (again?: boolean) => Promise<void>
  cooldown: (ms: number) => void
  /** Test seam: a shared budget is process-wide. */
  reset: () => void
}

/**
 * The hour, the share of it for refreshes and the fuse, as one gate.
 *
 * A cool-off from a 429 goes to all of them: OpenSea is telling us to stop, not
 * to slow down.
 *
 * The clock is injectable so the shape can be tested against a virtual hour
 * rather than a real one.
 */
export function createOpenSeaBudget(
  clock: { now?: () => number; delay?: (ms: number) => Promise<void> } = {},
): OpenSeaBudget {
  const now = clock.now ?? Date.now
  const limiter = (capacity: number, windowMs: number) =>
    createRequestLimiter({ capacity, windowMs, ...clock })
  const hourly = limiter(HOURLY_BUDGET, HOUR_MS)
  const refreshes = limiter(REFRESH_BUDGET, HOUR_MS)
  const burst = limiter(BURST_BUDGET, BURST_WINDOW_MS)
  /** When each read of this hour was let in, oldest first. */
  let spent: Array<number> = []
  let coolUntil = 0

  /** How long the next one would stand here. */
  const waitFor = (): number => {
    const t = now()
    spent = spent.filter((at) => t - at < HOUR_MS)
    const tooMany = spent.length + hourly.waiting() - HOURLY_BUDGET
    const leaves = spent[Math.min(tooMany, spent.length - 1)]
    const room = tooMany < 0 ? 0 : HOUR_MS - (t - (leaves ?? t))
    return Math.max(room, coolUntil - t)
  }

  return {
    async acquire(again = false) {
      if (again) {
        await refreshes.acquire()
      } else {
        const wait = waitFor()
        if (wait > PATIENCE_MS) {
          throw new ProviderThrottledError(OPENSEA_PROVIDER, 429, wait)
        }
      }
      await hourly.acquire()
      spent.push(now())
      await burst.acquire()
    },
    cooldown(ms) {
      coolUntil = Math.max(coolUntil, now() + ms)
      refreshes.cooldown(ms)
      hourly.cooldown(ms)
      burst.cooldown(ms)
    },
    reset() {
      spent = []
      coolUntil = 0
      refreshes.reset()
      hourly.reset()
      burst.reset()
    },
  }
}

/**
 * Shared process-wide: two boards open on two collections are one budget, and a
 * per-instance limiter would let them spend it twice.
 */
const limiter = createOpenSeaBudget()

/** When each read was last answered. */
const answered = new Map<string, number>()

function wasJustAnswered(url: string): boolean {
  const oldest = Date.now() - AGAIN_MS
  for (const [each, at] of answered) if (at < oldest) answered.delete(each)
  return answered.has(url)
}

export type OpenSeaFetchOptions = {
  method?: string
  body?: unknown
  /** Absolute URL, for the rare endpoint outside the v2 base. */
  absolute?: boolean
}

/**
 * One request, paced, authenticated and classified.
 *
 * The key rides in `x-api-key`, which OpenSea allows on the preflight for both
 * GET and POST. That is what makes the whole connector browser-viable: the
 * response also carries a reflected `access-control-allow-origin`, so the
 * hosted web terminal and the desktop webview take the same path and there is
 * no proxy anywhere in it.
 */
export async function openSeaFetch<T>(
  apiKey: string,
  path: string,
  options: OpenSeaFetchOptions = {},
): Promise<T> {
  return request<T>(apiKey, path, options, true)
}

async function request<T>(
  apiKey: string,
  path: string,
  options: OpenSeaFetchOptions,
  mayReplaceKey: boolean,
): Promise<T> {
  const { method = 'GET', body, absolute = false } = options
  const url = absolute ? path : `${OPENSEA_API_BASE}${path}`
  const isRead = method === 'GET'
  await limiter.acquire(isRead && wasJustAnswered(url))

  // Only a read: what became of an order that was given up on, nobody knows.
  const stop = isRead ? new AbortController() : null
  const timer = stop && setTimeout(() => stop.abort(), TIMEOUT_MS)
  let response: Response
  let answer: T | undefined
  try {
    response = await restFetch(url, {
      method,
      headers: {
        accept: 'application/json',
        'x-api-key': apiKey,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      ...(stop ? { signal: stop.signal } : {}),
    })
    if (response.ok) answer = (await response.json()) as T
  } catch (err) {
    if (stop?.signal.aborted) {
      throw new ProviderThrottledError(OPENSEA_PROVIDER, 504, 0)
    }
    // A browser sees a rate limit that arrives without CORS headers as a bare
    // TypeError with no readable status. Classifying it here is what stops a
    // throttle from surfacing as "the collection does not exist".
    throw providerThrottleFromNetworkError(err, OPENSEA_PROVIDER) ?? err
  } finally {
    if (timer) clearTimeout(timer)
  }

  if (response.status === 401 || response.status === 403) {
    // The key is dead, not the request. `./auth` retires it and hands back a
    // replacement (a freshly minted free-tier key, or the user's own once an
    // auto key is what was rejected), and the call is made again exactly once.
    //
    // Safe for the POST paths too, trading included: a 401 is the venue
    // refusing to read the request, so nothing was placed. What must never be
    // retried is a request whose outcome is unknown, and this is not one.
    //
    // Only a 401 counts as "this key is dead". A 403 is not the same claim: it
    // is what a geo block, a WAF rule or an endpoint outside the free tier all
    // look like, and none of those is fixed by a new key. Since OpenSea issues
    // only two a day per address, retiring a working key over an ambiguous
    // status would spend a scarce mint to change nothing.
    if (mayReplaceKey && response.status === 401) {
      const replacement = await replaceRejectedKey(apiKey)
      if (replacement) return request<T>(replacement, path, options, false)
    }
    throw new MissingKeyError()
  }
  if (!response.ok) {
    const throttled = providerThrottleFromResponse(response, OPENSEA_PROVIDER)
    if (throttled) {
      // A 5xx is trouble with this one read, and no reason to hold the others.
      if (throttled.status === 429) limiter.cooldown(throttled.retryAfterMs)
      throw throttled
    }
    throw new Error(`OpenSea REST error: ${response.status}`)
  }

  if (isRead) answered.set(url, Date.now())
  return answer as T
}

/**
 * There is no usable key, and we could not get one.
 *
 * Rarer than it used to be, and correspondingly more serious: it is thrown only
 * after `./auth` has failed to mint a free-tier key as well, so the honest
 * reading is "OpenSea is not issuing keys to this address right now" and the
 * fix is the user's own key. Its own type because it is the one failure with a
 * fix the user can act on, and a pane that names where to paste a key is worth
 * ten that say "request failed". The key is plugin CONFIG, not a trading
 * credential, so it is edited on the plugin rather than under Accounts.
 * Everything else that goes wrong here is either a throttle or a reason to try
 * the next provider.
 */
export class MissingKeyError extends Error {
  readonly __openSeaMissingKey = true
  /**
   * The cross-bundle sentinel the terminal reads. Duck-typed rather than
   * `instanceof`, because this class is minted inside a plugin bundle and read
   * in the app, and the two do not share a class identity across that seam.
   */
  readonly __nftNeedsKey = true
  /** The generic marker the plugin manager passes through unwrapped. */
  readonly __actionable = true
  constructor() {
    super(
      'OpenSea has no usable API key: the free one could not be issued and none is configured. Add your own key on the OpenSea plugin in the Plugin Store, then reload the board.',
    )
    this.name = 'MissingKeyError'
  }
}

export function isMissingKeyError(err: unknown): err is MissingKeyError {
  return (
    err instanceof Error &&
    (err as { __openSeaMissingKey?: boolean }).__openSeaMissingKey === true
  )
}

export { isProviderThrottledError }

/**
 * The refusal every action this provider does not serve must use.
 *
 * A throw, never a null. The plugin manager walks its fallback chain on a
 * thrown error and stops on a returned value, so a provider answering `null`
 * for something it simply does not publish ends the walk with "there is nothing
 * here" and blanks the pane. Copied deliberately from the DexScreener provider,
 * whose own header records the bug this prevents.
 */
export function unsupported(action: string, chain?: string): never {
  throw new Error(
    chain
      ? `OpenSea does not publish '${action}' on ${chain}.`
      : `OpenSea does not publish '${action}'.`,
  )
}
