// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What everything at Bitfinex has in common: the names of its coins and pairs,
 * and how a no is spelled.
 */

import { decimal, writeDecimal } from '../core/decimal'
import type { Refusal } from '../format'
import type { Side } from '../types'

export const PRICES = 'https://api-pub.bitfinex.com/v2'
export const ACCOUNT = 'https://api.bitfinex.com/v2'

// Names

/** Coins that everybody else knows by another name. */
const OTHERS_CALL_IT: Record<string, string | undefined> = {
  ALG: 'ALGO',
  BCHN: 'BCH',
  DSH: 'DASH',
  IOT: 'IOTA',
  UDC: 'USDC',
  UST: 'USDT',
}
const IT_CALLS = new Map(
  Object.entries(OTHERS_CALL_IT).map(([its, coin]) => [coin, its]),
)

/** In front of the money of its paper accounts, and of the pairs they trade. */
const PRACTICE = 'TEST'

export const isPractice = (pair: string): boolean => pair.startsWith(PRACTICE)

export function coinOf(its: string): string {
  const coin = isPractice(its) ? its.slice(PRACTICE.length) : its
  return OTHERS_CALL_IT[coin] ?? coin
}

/** Two names of three letters stand next to each other, others apart. */
export function coinsOf(pair: string): [base: string, quote: string] {
  const [base, quote] = pair.includes(':')
    ? pair.split(':')
    : [pair.slice(0, 3), pair.slice(3)]
  return [coinOf(base), coinOf(quote)]
}

export function idOf(base: string, quote: string): string {
  const both = [base, quote].map((coin) => IT_CALLS.get(coin) ?? coin)
  return `t${both.join(both.every(({ length }) => length === 3) ? '' : ':')}`
}

// Numbers

/** It counts what is sold below zero. */
export const sideOf = (amount: number): Side => (amount < 0 ? 'sell' : 'buy')

const SIZE_PLACES = 8

/** An amount without its sign, and without the dust a computer's sum leaves. */
export const sizeOf = (amount: number): string =>
  writeDecimal(decimal(Math.abs(amount).toFixed(SIZE_PLACES)))

// Refusals

/** Its numbers, by what they mean to whoever asked. All others are a no. */
const KIND_OF = new Map<number, Refusal['kind']>([
  [10100, 'key'],
  [10111, 'key'],
  [10112, 'key'],
  [10113, 'key'],
  [10114, 'key'],
  [10200, 'key'],
  [10300, 'unlisted'],
  [11010, 'busy'],
  // It may have done it all the same.
  [10000, 'network'],
  [10008, 'network'],
  [11000, 'network'],
  [20060, 'network'],
])

const OVERTAKEN = 10114

const WORDS: Array<[words: RegExp, kind: Refusal['kind']]> = [
  [/^symbol: invalid/i, 'unlisted'],
  [/^order(s)? not found|^order: (invalid|not found)/i, 'gone'],
  [/rate.?limit/i, 'busy'],
  [/^apikey|^permission|^key/i, 'key'],
]

export const troubleWith = (code: number, said: string): Refusal['kind'] =>
  WORDS.find(([words]) => words.test(said))?.[1] ??
  KIND_OF.get(code) ??
  'refused'

/** It lets nobody at this internet address in for a minute after that. */
const LOCKED_OUT_MS = 60_000

/** What it answers to something that was to be done. */
type Notice = [
  at: number,
  about: string,
  number: number | null,
  _: null,
  what: unknown,
  code: number | null,
  state: string,
  said: string,
]

/** A no is a short list that begins with 'error', or a notice of one. */
export function refusal(_: number, answer: any): Refusal | null {
  if (answer?.error) {
    const said = String(answer.error)
    const kind = troubleWith(0, said)
    return {
      kind,
      said,
      ...(kind === 'busy' ? { retryAfterMs: LOCKED_OUT_MS } : {}),
    }
  }
  if (!Array.isArray(answer)) return null
  if (answer[0] === 'error') {
    const [, code, words] = answer as [string, number, unknown]
    const said = String(words)
    const kind = troubleWith(code, said)
    return {
      kind,
      said: `${said} (${code})`,
      ...(kind === 'busy' ? { retryAfterMs: LOCKED_OUT_MS } : {}),
      ...(code === OVERTAKEN ? { again: true } : {}),
    }
  }
  const [, about, , , , code, state, said] = answer as Notice
  if (typeof about !== 'string' || !/-req$/.test(about)) return null
  return state === 'SUCCESS'
    ? null
    : { kind: troubleWith(code ?? 0, said), said }
}
