// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { ExchangeCredential } from '@/stores/credentials-store'

/**
 * The key a live bot trades with on a venue. One definition, because the
 * dialog that arms a bot names a key and the runtime uses one, and those have
 * to be the same key.
 */
export function liveCredential(
  credentials: ReadonlyArray<ExchangeCredential>,
  market: string | undefined,
): ExchangeCredential | undefined {
  return credentials.find((c) => c.market === market && c.mode === 'live')
}
