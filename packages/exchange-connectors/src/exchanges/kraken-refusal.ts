// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * How Kraken says no. Coins and accounts speak in codes such as
 * "EOrder:Insufficient funds", in a list when they answer a request and as one
 * text on a connection. The machine with the prices of futures has words of
 * its own.
 */

import type { TroubleKind } from '../errors'
import type { Refusal } from '../format'

const KINDS: Array<[words: RegExp, kind: TroubleKind]> = [
  [
    /^EAPI:Invalid|^EGeneral:Permission|^EAuth:Account|^(ESession:)?Invalid session/,
    'key',
  ],
  [
    /rate limit|too many requests|throttled|temporary lockout|apiLimitExceeded/i,
    'busy',
  ],
  // After the last one the order may be there all the same.
  [
    /^EService:(Unavailable|Busy|Deadline)|^EGeneral:Internal|^Server Error|^margin_unavailable/i,
    'network',
  ],
  [/^EOrder:(Unknown|Invalid) order$/i, 'gone'],
  [
    /unknown asset pair|not supported|unknown symbol|invalidArgument: symbol/i,
    'unlisted',
  ],
]

export const troubleWith = (said: string): TroubleKind =>
  KINDS.find(([words]) => words.test(said))?.[1] ?? 'refused'

/** The kind of trouble is for us, the words after it are for people. */
const wordsOf = (said: string): string => said.replace(/^E[A-Z]\w*:\s*/, '')

const OVERTAKEN = /^EAPI:Invalid nonce/

/**
 * A key that was deleted, or typed wrong. Whoever goes on trying one is locked
 * out, with every other key at the same internet address, for some 20 minutes.
 */
const NO_SUCH_KEY = /^EAPI:Invalid (key|signature)/
const LET_BE_MS = 30 * 60_000

export function refusal(_: number, answer: any): Refusal | null {
  const { error, errors } = answer ?? {}
  const said = [error, errors]
    .flat()
    // It has warnings too, and those begin with a W.
    .find((each) => typeof each === 'string' && !/^W[A-Z]\w*:/.test(each))
  if (!said) return null
  return {
    kind: troubleWith(said),
    said: wordsOf(said),
    ...(OVERTAKEN.test(said) ? { again: true } : {}),
    ...(NO_SUCH_KEY.test(said) ? { retryAfterMs: LET_BE_MS } : {}),
  }
}
