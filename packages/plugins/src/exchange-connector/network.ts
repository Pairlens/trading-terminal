// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How our exchange library sees Pairlens: which way it reaches the internet,
 * and what its errors are called over here.
 */

import {
  GeoRestrictedError,
  PlatformRestrictedError,
  ProviderThrottledError,
  THROTTLE_COOLDOWN_MS,
  TRANSIENT_COOLDOWN_MS,
} from '@pairlens/market-engine/errors'
import { restFetch } from '@pairlens/market-engine/http'
import { wakeMonitor } from '@pairlens/market-engine/wake-monitor'
import { connectWs } from '@pairlens/market-engine/ws-adapter'
import { isExchangeError } from '@pairlens/fast-exchange-connectors'
import type { Network } from '@pairlens/fast-exchange-connectors'

/** On the desktop through Rust, in a browser as a browser does. */
export const appNetwork: Network = {
  fetch: (url, init) => restFetch(url, init),
  connect: connectWs,
  wake: wakeMonitor,
}

/**
 * The library's error as the one the terminal knows: a dialog, a retry and a
 * notice each look for their own.
 */
export function appError(
  error: unknown,
  exchange: string,
  country: string,
): unknown {
  if (!isExchangeError(error)) return error
  const { kind, status, retryAfterMs, said, message } = error
  switch (kind) {
    case 'region':
      return new GeoRestrictedError(exchange, country, status ?? undefined)
    case 'needs-app':
      return new PlatformRestrictedError(exchange)
    case 'busy':
      return new ProviderThrottledError(
        exchange,
        status ?? 429,
        retryAfterMs ?? THROTTLE_COOLDOWN_MS,
      )
    case 'network': {
      if (status !== null) {
        return new ProviderThrottledError(
          exchange,
          status,
          retryAfterMs ?? TRANSIENT_COOLDOWN_MS,
        )
      }
      // What `isTransportError` goes by: nobody answered, so nothing is known.
      const silent = new Error(message, { cause: error })
      silent.name = 'NetworkError'
      return silent
    }
    default:
      return said && !message.includes(said)
        ? new Error(`${message}: ${said}`, { cause: error })
        : error
  }
}
