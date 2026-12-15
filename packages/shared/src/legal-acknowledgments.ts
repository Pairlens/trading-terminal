// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ---------------------------------------------------------------------------
// The acknowledgments a person accepts before their first trade.
//
// One source for the two places that ask: the terminal's "Before you trade"
// gate and the CLI's `setup` command. Before this module the version lived in
// the terminal alone, and the CLI placed live orders with no acceptance at
// all, so "every trade needs the acknowledgments" held in one client and not
// the other.
//
// The terminal renders these from its i18n catalog (`onboarding.legal.items.N`)
// because it speaks seventeen languages; the English text here is what the
// CLI prints, and `apps/terminal/src/lib/__tests__/legal-acknowledgments.test.ts`
// fails if it drifts from the catalog's English by a single character.
//
// Bump LEGAL_VERSION when the copy changes MATERIALLY. Every client then asks
// again before the next new order or new account; cancels, closes and
// browsing never wait on it.
// ---------------------------------------------------------------------------

export const LEGAL_VERSION = 1

export const LEGAL_TERMS_URL = 'https://pairlens.finance/terms'

export const LEGAL_ACKNOWLEDGMENTS_EN: ReadonlyArray<string> = [
  'I understand trading is risky and I can lose some or all of my funds.',
  'I’m responsible for complying with the laws of my country of residence and/or citizenship.',
  'My activity may have tax implications, and reporting them is my responsibility.',
  'Pairlens includes advanced tools. Not all of them are suitable for beginners.',
  'Crypto and equities are real assets; their value can be volatile and change frequently.',
  'When I connect an exchange or broker I use my own account and accept their terms of service, including any fees they charge on my trades or holdings.',
  'Pairlens does not back up my API keys or wallets by design. I alone keep backups, and Pairlens cannot recover lost funds, especially crypto wallets.',
  'Pairlens is an early preview (Beta), may contain bugs, and is provided “as is” with no warranty or liability. I’ll report issues I find.',
]

export const LEGAL_ACKNOWLEDGMENT_COUNT = LEGAL_ACKNOWLEDGMENTS_EN.length

/**
 * What a client stores once every acknowledgment is accepted. The terminal
 * keeps it in localStorage (`pairlens:legal-acknowledged`), the CLI in its
 * config file. Device-local in both: a consent record, never a credential,
 * and never sent anywhere.
 */
export type LegalAcknowledgmentRecord = {
  version: number
  /** ISO timestamp of the acceptance. */
  at: string
}

/** Parse a stored record, tolerating anything a hand-edited file holds. */
export function parseLegalAcknowledgment(
  value: unknown,
): LegalAcknowledgmentRecord | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const version = record['version']
  const at = record['at']
  if (typeof version !== 'number' || !Number.isInteger(version)) return null
  if (typeof at !== 'string' || Number.isNaN(Date.parse(at))) return null
  return { version, at }
}

/** Accepted, and accepted for the acknowledgments as they read today. */
export function isLegalAcknowledgmentCurrent(value: unknown): boolean {
  const record = parseLegalAcknowledgment(value)
  return record != null && record.version >= LEGAL_VERSION
}

/**
 * Is this a country someone DECLARED? An ISO 3166-1 alpha-2 code, nothing
 * else. Empty means "prefer not to say" and absent means "never asked"; both
 * browse fine and neither can trade, because every venue rule reads an empty
 * country as "no restriction applies".
 */
export function isDeclaredCountry(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]{2}$/.test(value)
}
