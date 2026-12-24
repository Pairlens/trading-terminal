// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The name other people see on a desk you share: the account's display name,
 * never the email. The App Server enforces the same two rules; checking them
 * here is what lets the form say it while you type.
 */

/** What fits on a card. Accounts from before the rule can carry more. */
export const PUBLIC_NAME_LENGTH = 40

/** New accounts wait this long before their first share, to keep spam out. */
export const SHARE_WAIT_MS = 48 * 60 * 60 * 1000

const LOOKALIKES: Record<string, string> = {
  4: 'a',
  3: 'e',
  1: 'i',
  0: 'o',
  5: 's',
}

/** `P4irlens Team` reads as us. Only Pairlens' own desks may do that. */
export function posesAsPairlens(name: string): boolean {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/[43105]/g, (digit) => LOOKALIKES[digit] ?? digit)
    .includes('pairlens')
}

/** When this account may share, or null when it already may. */
export function sharesFrom(
  createdAt: Date | string | number | null | undefined,
  now: number,
): number | null {
  if (createdAt == null) return null
  const signedUp = new Date(createdAt).getTime()
  if (!Number.isFinite(signedUp)) return null
  const from = signedUp + SHARE_WAIT_MS
  return from > now ? from : null
}
