// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** How Gate spells what goes both ways: requests, topics and refusals. */

import { decimal, writeDecimal } from '../core/decimal'
import { bytesOf, hex, hmacSha512 } from '../core/hmac'
import type { Ask, Refusal } from '../format'
import type { Key } from '../types'

/** What it says no with. */
type GateNo = { label?: string; message?: string; detail?: string }

export type GateFrame = {
  channel: string
  event?: string
  time_ms?: number
  payload?: Array<string> | null
  result?: unknown
  error?: { code?: number; message?: string } | null
}

export type GateTopic = {
  channel: string
  payload: Array<string>
  /** Only where it is about somebody's account. */
  key?: Key
}

// Values

export const plain = (value: string | number): string =>
  writeDecimal(decimal(value))

/** Null where it writes 0 or nothing for "there is none". */
export const above0 = (value: string | number | null | undefined) =>
  Number(value) > 0 ? Number(value) : null

/** Milliseconds, that may come with a fraction. */
export const momentOf = (ms: string | number): number => Math.floor(Number(ms))

// Names

/**
 * Coins that go by another name everywhere else. BIFI is Beefy and VAI a dollar,
 * and Gate has neither: it sold others under these names first.
 */
const COINS: Record<string, string> = {
  BIFI: 'BITCOINFILE',
  NANO: 'XNO',
  ORT: 'XREATORS',
  VAI: 'VAIOT',
}
export const coinOf = (theirs: string): string => COINS[theirs] ?? theirs

/** Null for a coin that is another one here. */
export const theirNameOf = (coin: string): string | null =>
  coin in COINS
    ? null
    : (Object.keys(COINS).find((theirs) => COINS[theirs] === coin) ?? coin)

// Requests

export const ask = <T>(to: string, read: (answer: any) => T): Ask<T> => ({
  to,
  read,
})

/** Some coins have a name in Chinese. */
export const named = (id: string): string =>
  `currency_pair=${encodeURIComponent(id)}`

export const seal = (key: Key, words: string): string =>
  hex(hmacSha512(bytesOf(key.secret), bytesOf(words)))

// Topics

export const nameOf = (channel: string, payload: Array<string>): string => {
  // Of a book it says the pair, and how deep only on some of them.
  const about = payload.join('_').replace(/^ob\.(.+)\.\d+$/, '$1')
  return `${channel}:${about}`
}

const spell =
  (event: 'subscribe' | 'unsubscribe') =>
  (topics: Array<GateTopic>): Array<string> =>
    topics.map(({ channel, payload, key }) => {
      const time = Math.floor(Date.now() / 1000)
      const words = `channel=${channel}&event=${event}&time=${time}`
      return JSON.stringify({
        time,
        channel,
        event,
        payload,
        ...(key
          ? {
              auth: {
                method: 'api_key',
                KEY: key.apiKey,
                SIGN: seal(key, words),
              },
            }
          : {}),
      })
    })

export const join = spell('subscribe')
export const leave = spell('unsubscribe')

// Refusals

/** What each of its labels means, the first that fits. */
const LABELS: Array<[RegExp, Refusal['kind']]> = [
  [
    /^(INVALID_(CREDENTIALS|KEY|SIGNATURE)|IP_FORBIDDEN|READ_ONLY|FORBIDDEN|MISSING_REQUIRED_HEADER|REQUEST_EXPIRED|ACCOUNT_LOCKED)$/,
    'key',
  ],
  [/^INVALID_CURRENCY(_PAIR)?$/, 'unlisted'],
  [/ORDER_(NOT_FOUND|CLOSED|CANCELLED|FINISHED)$/, 'gone'],
  [/^TOO_(BUSY|MANY_REQUESTS|FAST)$/, 'busy'],
  [/^(INTERNAL|SERVER_ERROR)$/, 'network'],
]

/** A socket names no label. It has a number, and at times one in its words. */
const kindOf = (label: string): Refusal['kind'] | undefined =>
  LABELS.find(([words]) => words.test(label))?.[1]

export function refusal(status: number, answer: any): Refusal | null {
  if (status < 400) return null
  const { label, message, detail } = (answer ?? {}) as GateNo
  if (!label) return null
  const words = message || detail
  return {
    // A server in trouble may use any label.
    kind: kindOf(label) ?? (status >= 500 ? 'network' : 'refused'),
    said: words ? `${label}: ${words}` : label,
  }
}

/** What a socket will not send, and why. */
export function noOf({ message = '' }: NonNullable<GateFrame['error']>) {
  const label = /^[A-Z_]+(?=:|$)/.exec(message)?.[0] ?? ''
  const isOdd = /unknown currency pair/i.test(message)
  return {
    refused: message || 'no reason given',
    kind: kindOf(label) ?? (isOdd ? ('unlisted' as const) : undefined),
  }
}
