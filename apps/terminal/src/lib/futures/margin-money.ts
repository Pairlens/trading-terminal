// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a perpetual is paid with, for "Available" on both tickets.
 *
 * Mostly the currency it is settled in. OKX lets an account in Europe choose
 * what a dollar is, so its contracts count in USD and take USDC, and a ticket
 * that looked for USD said that there is nothing.
 */
type Money = { currency: string; total: string; settles?: string }

export function marginMoney(
  settle: string,
  held: Iterable<Money>,
): Pick<Money, 'currency' | 'total'> {
  let same: Money | null = null
  for (const row of held) {
    if (row.settles === settle) return row
    if (row.currency === settle) same = row
  }
  return same ?? { currency: settle, total: '0' }
}
