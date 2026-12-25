// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Reading the parts of a pool the way GeckoTerminal writes them. */
import type { PoolToken } from '@pairlens/market-engine/pool-leg'

/** Parse a numeric string the API may send as null, '', or 'NaN'. */
export function numberOrNull(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || value.trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Split a pool label into its two legs.
 *
 * GeckoTerminal names pools `BASE / QUOTE` and EVM venues append the fee tier
 * (`BRETT / WETH 1%`), so the quote leg is the first word after the slash.
 */
export function splitPoolName(name: string): {
  base: string | null
  quote: string | null
} {
  const parts = name.split(' / ')
  if (parts.length < 2) return { base: null, quote: null }
  const base = parts[0]?.trim() || null
  const quote = parts[1]?.trim().split(/\s+/)[0] || null
  return { base, quote }
}

export type RawPoolRelationships = {
  base_token?: { data?: { id?: string } }
  quote_token?: { data?: { id?: string } }
}

/** The pool's two coins, off its name (`USDC / WETH 0.05%`) and its links. */
export function poolLegs(
  name: string,
  network: string,
  relationships: RawPoolRelationships | undefined,
): { base: PoolToken; quote: PoolToken } {
  const { base, quote } = splitPoolName(name)
  const address = (id: string | undefined) =>
    id?.startsWith(`${network}_`) ? id.slice(network.length + 1) : null
  return {
    base: {
      symbol: base,
      address: address(relationships?.base_token?.data?.id),
    },
    quote: {
      symbol: quote,
      address: address(relationships?.quote_token?.data?.id),
    },
  }
}
