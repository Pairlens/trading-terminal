// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How many coins an exit has to sell, read from what the connector answered.
 * Null is "not known", and the exit then goes out at the size it asked for.
 */
import type { NormalizedBalance } from '@pairlens/market-engine/types'

const rowsOf = (answer: unknown): Array<NormalizedBalance> =>
  Array.isArray(answer) ? (answer as Array<NormalizedBalance>) : []

/** On an exchange, whose rows carry the same name the pair does. */
export function coinsHeld(answer: unknown, coin: string): number | null {
  const rows = rowsOf(answer)
  if (rows.length === 0) return null
  const row = rows.find((b) => b.currency === coin)
  // An account with rows and none for this coin has not booked the buy yet.
  return row ? Number(row.available) : 0
}

/**
 * In a wallet. The pair names a token by its address, and the connectors label
 * rows by symbol, or by the start of the address for one they don't know. Two
 * tokens can share a symbol, and then the row says nothing.
 */
export function tokensHeld(
  answer: unknown,
  address: string,
  symbol: string,
): number | null {
  const names = [address, symbol, address.slice(0, 8)]
  const found = rowsOf(answer).filter((b) => names.includes(b.currency))
  return found.length === 1 ? Number(found[0].available) : null
}
