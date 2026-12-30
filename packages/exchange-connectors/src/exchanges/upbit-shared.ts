// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** What Upbit's prices and its accounts have in common. */

import type { Refusal } from '../format'

/**
 * Coins with a name of Upbit's own, as another one had taken theirs there.
 * Held by price, 30 December 2026.
 */
const COINS: Record<string, string> = {
  MEME2: 'MEME',
  MET2: 'MET',
}
export const coinOf = (theirs: string): string => COINS[theirs] ?? theirs

const theirNameOf = (coin: string): string =>
  Object.keys(COINS).find((theirs) => COINS[theirs] === coin) ?? coin

/** What a coin is paid in comes first. */
export const idOf = (base: string, quote: string): string =>
  `${quote}-${theirNameOf(base)}`

/** Some of its times say what clock they go by. The others are in UTC. */
export const momentOf = (said: string): number =>
  Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/.test(said) ? said : `${said}Z`)

// Refusals

type UpbitNo = { error?: { name?: string | number; message?: string } }

/** A key without the permission for what it was used for. */
export const MAY_NOT = 'out_of_scope'
const ABOUT_KEY = new Set([
  'invalid_access_key',
  'invalid_query_payload',
  'jwt_verification',
  'expired_access_key',
  'no_authorization_ip',
  'no_authorization_token',
  MAY_NOT,
])
const UNLISTED = new Set(['404', 'notfoundmarket'])

/** Its own name for what went wrong stands at the end of what we say it said. */
export const isAbout = (said: string, code: string): boolean =>
  said === code || said.endsWith(`(${code})`)

export const isAboutKey = (said: string): boolean =>
  [...ABOUT_KEY].some((code) => isAbout(said, code))

export function refusal(status: number, answer: UpbitNo): Refusal | null {
  const { name, message } = answer?.error ?? {}
  if (name === undefined) return null
  const code = String(name)
  const said = message ? `${message} (${code})` : code
  // 418 is for whoever went on asking after a 429.
  if (status === 429 || status === 418) return { kind: 'busy', said }
  if (status >= 500) return { kind: 'network', said }
  if (ABOUT_KEY.has(code)) return { kind: 'key', said }
  // It has seen this number before, and has not read any further.
  if (code === 'nonce_used') return { kind: 'refused', said, again: true }
  if (code === 'order_not_found') return { kind: 'gone', said }
  return { kind: UNLISTED.has(code) ? 'unlisted' : 'refused', said }
}
