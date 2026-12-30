// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Which of OKX's three companies somebody deals with. */

// EU member states + EEA.
export const EU_COUNTRIES = new Set([
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
  'IS',
  'LI',
  'NO',
])

export const US_COUNTRIES = new Set(['US', 'AU'])

/** The entity's own host for a country, the one an order is signed for. */
export function okxHost(country: string): string {
  const code = country.toUpperCase()
  if (US_COUNTRIES.has(code)) return 'us.okx.com'
  if (EU_COUNTRIES.has(code)) return 'eea.okx.com'
  return 'www.okx.com'
}

/**
 * An OKX API key exists on exactly ONE regional entity — the one the account
 * was registered with (verified live: an EEA key returns 50119 "API key
 * doesn't exist" on www/us and authenticates on eea). Routing by the user's
 * country is only a guess at that entity, and it is wrong whenever someone
 * trades away from where they registered. `entity` is the per-credential
 * override: it names the account's home entity directly, and credentialed
 * calls route there regardless of the country setting. Empty = no override.
 *
 * This KEEPS the legal boundary — orders still go to the entity the account
 * belongs to; the override only corrects which entity that is.
 */
export type OkxEntity = 'global' | 'eea' | 'us' | ''

/**
 * Resolve the routing country for credentialed calls: an explicit account
 * entity wins, otherwise the caller's country. Returns a representative
 * country code so every downstream path (regional origin, dev-proxy prefix,
 * demo WS host) keeps working unchanged.
 */
export function resolveOkxTradingCountry(
  entity: string | undefined,
  country: string,
): string {
  switch (entity) {
    case 'us':
      return 'US'
    case 'eea':
      return 'DE'
    case 'global':
      return ''
    default:
      return country
  }
}
