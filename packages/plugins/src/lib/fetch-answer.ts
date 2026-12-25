// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  OPAQUE_COOLDOWN_MS,
  OPAQUE_FAILURE_STATUS,
  ProviderThrottledError,
  isProviderThrottledError,
} from '@pairlens/market-engine/errors'
import { restFetch } from '@pairlens/market-engine/http'
import { assertNotThrottled } from '@pairlens/market-engine/provider-throttle'

/**
 * `restFetch` for a question whose answer may be "no".
 *
 * The response when the provider answered, null when it said no (a pair without
 * a route, a token it does not know), and a throw when it did not answer: too
 * many requests, an error of its own, no connection. Those used to be a "no"
 * as well, so a busy Jupiter read as "no route for this pair" and a busy
 * GeckoTerminal as "cannot resolve pair".
 */
export async function fetchAnswer(
  provider: string,
  url: string,
  init?: RequestInit,
): Promise<Response | null> {
  const res = await restFetch(url, init).catch((cause: unknown) => {
    // A browser says TypeError and the desktop app a sentence of its own.
    const silent = new ProviderThrottledError(
      provider,
      OPAQUE_FAILURE_STATUS,
      OPAQUE_COOLDOWN_MS,
    )
    silent.cause = cause
    throw silent
  })
  assertNotThrottled(res, provider)
  return res.ok ? res : null
}

/** What a ticket says when a question in front of the order had no answer. */
export function notSent(error: unknown): { success: false; error: string } {
  if (isProviderThrottledError(error)) {
    return {
      success: false,
      error: `${error.provider} did not answer, so nothing was sent. Try again in a moment.`,
    }
  }
  return {
    success: false,
    error: error instanceof Error ? error.message : String(error),
  }
}
