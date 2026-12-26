// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ---------------------------------------------------------------------------
// Mandatory updates: how a terminal says which version it is, and how the App
// Server says that version is too old for an account.
//
//   GET /api/client-policy           → ClientPolicyResponse
//   any signed-in or sign-in route   → 426 { code: UPDATE_REQUIRED, minVersion }
//
// Only the account is behind it (sign-in, sync, sharing). Charts, exchange
// connections and orders never pass through the App Server, so an old version
// always keeps trading.
//
// The terminal repo and the App Server repo carry the same copy of this file.
// ---------------------------------------------------------------------------

/** `desktop/0.10.0`, `web/0.10.0`, or `dev/0.10.0` for a checkout. */
export const CLIENT_VERSION_HEADER = 'X-Pairlens-Client'

export const CLIENT_POLICY_PATH = '/api/client-policy'

/** `code` of the refusal, next to HTTP status 426. */
export const UPDATE_REQUIRED = 'UPDATE_REQUIRED'

export type ClientSurface = 'desktop' | 'web' | 'dev'

export type ClientPolicyResponse = {
  /** The oldest version that may use an account. `null`: any version may. */
  minVersion: string | null
}

export type UpdateRequiredBody = {
  code: typeof UPDATE_REQUIRED
  minVersion: string
  /** For a client that predates this file and only shows what it is told. */
  message: string
  error: string
}

export function clientVersionHeader(
  surface: ClientSurface,
  version: string,
): string {
  return `${surface}/${version}`
}

export function parseClientVersionHeader(
  value: string | null | undefined,
): { surface: ClientSurface; version: string } | null {
  const match = /^(desktop|web|dev)\/([\w.+-]{1,40})$/.exec(value?.trim() ?? '')
  if (!match) return null
  const [, surface, version = ''] = match
  return { surface: surface as ClientSurface, version }
}

/**
 * `x.y.z` padded, so that two of them compare as text. Anything else, a
 * pre-release included, is `null`.
 */
function sortable(version: string): string | null {
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version)) return null
  return version
    .split('.')
    .map((part) => part.padStart(6, '0'))
    .join('.')
}

export function isPlainVersion(version: string): boolean {
  return sortable(version) !== null
}

/**
 * Whether `version` is older than `floor`. When either is not a plain `x.y.z`
 * the answer is no: telling somebody on a good version that it is too old is
 * worse than missing one that is.
 */
export function isVersionBelow(version: string, floor: string): boolean {
  const a = sortable(version)
  const b = sortable(floor)
  return a !== null && b !== null && a < b
}
