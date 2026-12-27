// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { PoolListingEntry } from '@pairlens/shared/instrument-types'

/**
 * The chains the new-pools feed sweeps.
 *
 * Fixed and short on purpose: every chain here is one request per refresh out
 * of a ~25/minute provider budget the candle poller, the tape and the chain
 * rail are already spending. These four carry the overwhelming majority of new
 * pool creation; adding the long tail would cost the pair chart its headroom to
 * show a handful more rows nobody scrolls to.
 *
 * Pairlens market ids, not provider slugs — Solana's market is `jupiter`, after
 * the connector that trades it, and the provider mapping happens inside the
 * plugin.
 */
export const NEW_POOL_MARKETS: ReadonlyArray<string> = [
  'jupiter',
  'ethereum',
  'base',
  'bsc',
]

/** A newly created pool, tagged with the Pairlens market it can be opened on. */
export type NewPoolRow = {
  market: string
  pool: PoolListingEntry
}
