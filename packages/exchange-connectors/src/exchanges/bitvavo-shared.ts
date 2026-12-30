// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** What Bitvavo's prices and its accounts have in common. */

import { decimal, writeDecimal } from '../core/decimal'
import type { News, Refusal, SocketRule } from '../format'

/** Zeros at the end mean nothing: 5.00 is 5. */
export const plain = (text: string): string => writeDecimal(decimal(text))

// Refusals

/** Its numbers, by what they mean to whoever asked. All others are a no. */
const KINDS: Array<[kind: Refusal['kind'], codes: Array<number>]> = [
  [
    'key',
    [300, 301, 303, 305, 306, 307, 308, 309, 310, 311, 313, 317, 318, 320, 322],
  ],
  ['region', [319]],
  ['busy', [105, 107, 111, 112, 419]],
  ['unlisted', [219]],
  ['gone', [240]],
  // It may have done it all the same.
  ['network', [101, 108, 109, 400]],
]
const KIND_OF = new Map(
  KINDS.flatMap(([kind, codes]) => codes.map((code) => [code, kind] as const)),
)

/** Asked too often. A key has to wait a minute then, and an address longer. */
const SHUT_OUT = 105
const SHUT_OUT_MS = 60_000

/** A value it does not take, which may be the name of a pair. */
const BAD_VALUE = 205
const isPair = (said: string | undefined): boolean =>
  /^market parameter/i.test(said ?? '')

/** A key without the permission to trade. */
export const MAY_NOT = 310

export type No = { errorCode?: number; error?: string }

/** Its number for what went wrong, out of what `refusal` says that it said. */
export const codeIn = (said: string): number =>
  Number(/(\d+)\)?$/.exec(said)?.[1])

export const kindOf = (code: number): Refusal['kind'] =>
  KIND_OF.get(code) ?? 'refused'

export function refusal(_: number, answer: No | null): Refusal | null {
  const { errorCode: code, error } = answer ?? {}
  if (!code) return null
  const kind = code === BAD_VALUE && isPair(error) ? 'unlisted' : kindOf(code)
  return {
    kind,
    said: error ? `${error} (${code})` : String(code),
    ...(code === SHUT_OUT ? { retryAfterMs: SHUT_OUT_MS } : {}),
  }
}

// Its sockets

/** What it tells by itself has an `event`, and an answer has an `action`. */
export type Frame = No & {
  event?: string
  action?: string
  requestId?: number
  response?: any
} & Record<string, any>

export const says = (action: string, about: object): string =>
  JSON.stringify({ action, ...about })

/** `read` gets everything but the answer to our ping. */
export const socket = (
  read: (frame: Frame, notes: Map<string, unknown>) => Array<News>,
): Pick<SocketRule, 'url' | 'ping' | 'read'> => ({
  url: () => 'wss://ws.bitvavo.com/v2/',
  ping: { everyMs: 20_000, frame: () => says('getTime', {}) },
  read: (frame: Frame, { notes }) =>
    frame.action === 'getTime' ? ['pong'] : read(frame, notes),
})
