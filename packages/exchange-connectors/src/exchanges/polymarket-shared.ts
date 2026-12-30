// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** What Polymarket's prices and its accounts have in common. */

import type { Refusal } from '../format'

/** Its order book, and all that goes with an order. */
export const CLOB = 'https://clob.polymarket.com'
/** What there is to bet on. */
export const GAMMA = 'https://gamma-api.polymarket.com'
/** What happened: trades, prices, and what people hold. */
export const DATA = 'https://data-api.polymarket.com/v2'

/**
 * What it counts in is its own dollar, which is worth one USDC and is made of
 * one: that is the name people know.
 */
export const USDC = 'USDC'

/** What the other answer costs. One of each always pays 1. */
export const otherPrice = (price: number): number =>
  Number((1 - price).toFixed(6))

/** A list, which part of its API writes as a text. */
export function listOf(raw: unknown): Array<string> {
  if (Array.isArray(raw)) return raw.map(String)
  if (typeof raw !== 'string' || !raw) return []
  const list: unknown = JSON.parse(raw)
  return Array.isArray(list) ? list.map(String) : []
}

type No = {
  error?: string
  errorMsg?: string
  success?: boolean
  retry_after_seconds?: number
  /** Orders that stay, and why. */
  not_canceled?: Record<string, string>
}

/** The words that need others, or that mean something else than a plain no. */
const SAID: Array<[words: RegExp, refusal: Refusal]> = [
  // The first one with this number arrived, so it is there to be found.
  [/duplicated/i, { kind: 'network' }],
  [
    /allowance is not enough/i,
    {
      kind: 'refused',
      said: 'This account has not let Polymarket trade with its money yet. Place one order at polymarket.com with the same wallet, and it asks for that',
    },
  ],
  [
    /not enough balance/i,
    {
      kind: 'refused',
      said: 'The account has not enough for this order. What waits in other orders counts as spent',
    },
  ],
  [
    /no orders found to match|no matching orders/i,
    {
      kind: 'refused',
      said: 'Nobody takes the other side of this order at a price close to the best one',
    },
  ],
  [
    /address in closed only mode/i,
    {
      kind: 'refused',
      said: 'Polymarket lets this account close what it has and open nothing new',
    },
  ],
  [
    /address banned|account is (frozen|paused)/i,
    { kind: 'refused', said: 'Polymarket has blocked this account' },
  ],
  [
    /account is not registered/i,
    {
      kind: 'refused',
      said: 'There is no money of this account at Polymarket yet. Put some in at polymarket.com first',
    },
  ],
  [
    /post.only.mode/i,
    {
      kind: 'refused',
      said: 'Polymarket is starting again and takes only orders that wait in the book now. This is over in some minutes',
    },
  ],
  [
    /trading is currently (disabled|cancel-only)/i,
    { kind: 'refused', said: 'Polymarket takes no new orders right now' },
  ],
  [
    /^(event|market|profile|token)s? not found|not found error/i,
    { kind: 'gone' },
  ],
]

/** What it answers for about a minute and a half, once a week or so. */
const STARTS_AGAIN = 425

export function refusal(status: number, answer: No | null): Refusal | null {
  const [stays] = Object.values(answer?.not_canceled ?? {})
  if (stays) {
    const isOver = /not found|already|matched/i.test(stays)
    return { kind: isOver ? 'gone' : 'refused', said: stays }
  }
  const no = answer?.error || answer?.errorMsg || undefined
  // An order may be refused with a status that says it went well.
  if (status < 400 && answer?.success !== false && !answer?.errorMsg) {
    return null
  }
  if (status === 429) {
    const seconds = answer?.retry_after_seconds
    return {
      kind: 'busy',
      said: no,
      ...(seconds ? { retryAfterMs: seconds * 1_000 } : {}),
    }
  }
  if (status === STARTS_AGAIN) {
    return {
      kind: 'refused',
      said: 'Polymarket is starting its market again. Try once more in a minute or two',
    }
  }
  const known = no && SAID.find(([words]) => words.test(no))?.[1]
  if (known) return { said: no, ...known }
  return { kind: kindOf(status, no), said: no }
}

function kindOf(status: number, no: string | undefined): Refusal['kind'] {
  if (status === 401) return 'key'
  if (status === 403) return no && /region/i.test(no) ? 'region' : 'refused'
  if (status === 404) return 'gone'
  return status === 408 || status >= 500 ? 'network' : 'refused'
}
