// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** What Kalshi's prices and its accounts have in common. */

import { decimal, minus, writeDecimal } from '../core/decimal'
import type { Refusal, Where } from '../format'

const PATH = '/trade-api/v2'

/** Where everything is asked, but nothing is done. */
export const readsAt = ({ paper }: Pick<Where, 'paper'>): string =>
  paper
    ? `https://external-api-read.demo.kalshi.co${PATH}`
    : `https://external-api-read.kalshi.com${PATH}`

/** Where orders go. */
export const writesAt = ({ paper }: Pick<Where, 'paper'>): string =>
  paper
    ? `https://external-api.demo.kalshi.co${PATH}`
    : `https://external-api.kalshi.com${PATH}`

// Numbers

const ONE = decimal('1')

/** Zeros at the end mean nothing: 0.5600 is 0.56. */
export const plain = (text: string): string => writeDecimal(decimal(text))

/** What the other outcome costs. One of each always pays 1. */
export const otherPrice = (text: string): string =>
  writeDecimal(minus(ONE, decimal(text)))

/** Null for a zero, which it writes where there is nothing. */
export const above0 = (text: string | null | undefined): string | null =>
  text && Number(text) > 0 ? plain(text) : null

// Its two outcomes

const NO = '-NO'

/**
 * Kalshi has one name for a question and books for both answers under it. Here
 * each answer has a name: its own for Yes, and one with an ending for No.
 */
export const noOf = (ticker: string): string => ticker + NO

/** What an outcome may be the No of. A question can end in "-NO" by itself. */
export const withoutNo = (id: string): string | null =>
  id.endsWith(NO) ? id.slice(0, -NO.length) : null

// Refusals

type No = {
  error?: { code?: string; message?: string; details?: string }
  code?: string
  message?: string
  details?: string
}

/** What it says of a question, an order or an event that it does not have. */
const MISSING = 'not_found'

/** The ones that are not simply a no. */
const KINDS: Record<string, Refusal['kind']> = {
  [MISSING]: 'gone',
  market_not_found: 'unlisted',
  permission_denied: 'key',
  subaccount_is_restricted_by_API_key: 'key',
  // The first one with this id is on its way, or arrived.
  order_in_progress: 'network',
  order_already_exists: 'network',
}

/** Its money is in parts, and each question is paid from one of them. */
const OTHER_PART = 'insufficient_shard_balance'

export const MAY_NOT_TRADE =
  'This Kalshi key may not do all it takes. It has to have "read" and "write" among its scopes, which are chosen when a key is made'
/** The scope is named behind it, such as "write::trade". */
const NO_SCOPE = 'insufficient_scope'

/** What is wrong with a key it says in codes, and in the same words each time. */
const OF_KEYS: Record<string, string> = {
  INVALID_PARAMETER: 'That is no key ID of Kalshi',
  NOT_FOUND:
    'Kalshi has no key with this ID. Keys for its practice site and for real money are not the same',
  INCORRECT_API_KEY_SIGNATURE: 'The private key is not the one of this key ID',
  PERMISSION_DENIED:
    'This key may not be used from here. It may be for a list of internet addresses only',
}

const SAID: Record<string, string> = {
  header_timestamp_expired:
    'The clock of this computer is more than 30 seconds off',
  [OTHER_PART]:
    'There is no money in the part of your account that this question is paid from. You can move some at https://kalshi.com/account/exchange-indexes',
  invalid_price: 'This question does not take that price',
  market_inactive: 'This question takes no orders now',
  too_many_open_orders: 'You have as many open orders as Kalshi allows',
}

/**
 * What it lets through grows back all the time, enough for four of the dearest
 * questions in a second. We stay below it, so somebody else has used it up:
 * everybody behind one address shares it.
 */
const COOL_OFF_MS = 1_000

export function refusal(status: number, answer: No | null): Refusal | null {
  if (status < 400) return null
  const { code = '', message, details } = answer?.error ?? answer ?? {}
  if (status === 429) return { kind: 'busy', retryAfterMs: COOL_OFF_MS }
  const said =
    (status === 401 ? OF_KEYS[details ?? ''] : undefined) ??
    (code.startsWith(NO_SCOPE) ? MAY_NOT_TRADE : SAID[code]) ??
    (details || message || code.replace(/_/g, ' ') || undefined)
  return { kind: KINDS[code] ?? kindOf(status, code), said }
}

function kindOf(status: number, code: string): Refusal['kind'] {
  if (status === 401 || code.startsWith(NO_SCOPE)) return 'key'
  // What it has against a country is a sentence, another one every time.
  if (status === 403 && code) return 'region'
  return status === 408 || status >= 500 ? 'network' : 'refused'
}

/** What to take for the answer when it has no such thing. */
export const orElse =
  <T>(answer: T) =>
  (said: string): { answer: T } | null =>
    /^not.found$/i.test(said) ? { answer } : null
