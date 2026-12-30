// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What everything at Crypto.com has in common: where it is, how a no is
 * spelled, and how its two connections talk.
 */

import type { News, Refusal, SocketRule, Where } from '../format'

const hostOf = ({ paper }: Where) =>
  paper
    ? { rest: 'uat-api.3ona.co', socket: 'uat-stream.3ona.co' }
    : { rest: 'api.crypto.com', socket: 'stream.crypto.com' }

export const homeOf = (where: Where): string =>
  `https://${hostOf(where).rest}/exchange/v1`

/** Null where it writes nothing, or 0, for "there is none". */
export const above0 = (value: string | null | undefined): number | null =>
  Number(value) > 0 ? Number(value) : null

// Refusals

/** Its numbers, by what they mean to whoever asked. All others are a no. */
const KINDS: Array<[kind: Refusal['kind'], codes: Array<number>]> = [
  ['key', [40101, 40103]],
  ['busy', [42901]],
  ['unlisted', [206, 209]],
  ['gone', [212, 307, 316, 40401, 130008]],
  // It may have done it all the same.
  ['network', [40801, 50001]],
]
const KIND_OF = new Map(
  KINDS.flatMap(([kind, codes]) => codes.map((code) => [code, kind] as const)),
)

/** What it says in a word or a number, of the things that happen to people. */
const PLAINLY: Record<number, string | undefined> = {
  202: 'The account is suspended',
  208: 'This market cannot be traded right now',
  213: 'It does not take an order of this size',
  224: 'The market did not take the order',
  306: 'There is not enough in the account for this order',
  308: 'It does not take this price',
  309: 'This market is closed right now',
  312: 'The price is above the highest one it takes now',
  313: 'The price is below the lowest one it takes now',
  314: 'The order is larger than it allows',
  315: 'The price is too far from the market',
  318: 'There are too many open orders',
  321: 'There is not enough in the account for this order',
  406: 'The account is not active',
  410: 'The account is not active',
  415: 'The order is smaller than it takes',
  606: 'The price moved too far for this order',
  40101: 'It does not know the key, or the secret is another one',
  40103: 'The key only works from the internet addresses it was made for',
  40104: 'The account may not do this at its level',
  43003: 'It could not be filled at once and whole',
  43004: 'Nothing was there to fill it at once',
  43005: 'It would have been filled at once, and it was only to wait',
  43012: 'It would have traded with another order of the same account',
}

/** One of its numbers in words. Null for "nothing was wrong". */
export const plainly = (
  code: string | number | null | undefined,
): string | null => {
  const number = Number(code)
  if (!code || number === 0) return null
  return PLAINLY[number] ?? `Its reason is number ${code}`
}

type Answer = { code?: number; message?: string }

export function refusal(_: number, answer: Answer | null): Refusal | null {
  const { code, message } = answer ?? {}
  if (!code) return null
  const isUnlisted = /^(unknown symbol|invalid instrument)/i.test(message ?? '')
  return {
    kind: isUnlisted ? 'unlisted' : (KIND_OF.get(code) ?? 'refused'),
    said: PLAINLY[code] ?? (message ? `${message} (${code})` : `Code ${code}`),
  }
}

// Connections

export type Frame = {
  /** Of what was asked, and -1 of what it tells by itself. */
  id: number
  method: string
  code?: number
  message?: string
  /** What it says no to, or what a book is about before the first of it. */
  channel?: string
  result?: {
    /** What was asked for, such as `ticker.BTC_USD`. */
    subscription?: string
    channel?: string
    data?: Array<any>
  }
}

/** A book needs to be told how. Next to any other channel this says nothing. */
const BOOK = {
  book_subscription_type: 'SNAPSHOT_AND_UPDATE',
  book_update_frequency: 10,
}

export const spell = (
  method: 'subscribe' | 'unsubscribe',
  channels: Array<string>,
): string =>
  JSON.stringify({
    id: 1,
    method,
    params: { channels, ...(method === 'subscribe' ? BOOK : {}) },
    nonce: Date.now(),
  })

/** `read` gets what it tells of a topic. */
export const socket = (
  path: 'market' | 'user',
  read: (told: Required<NonNullable<Frame['result']>>) => Array<News>,
): Pick<
  SocketRule,
  'url' | 'silenceMs' | 'pace' | 'join' | 'leave' | 'read'
> => ({
  url: (where) => `wss://${hostOf(where).socket}/exchange/v1/${path}`,
  // It asks whether we are there every 30 seconds.
  silenceMs: 70_000,
  pace: { frames: 20, perMs: 1_000 },
  join: (channels) => [spell('subscribe', channels)],
  leave: (channels) => [spell('unsubscribe', channels)],
  read: (frame: Frame, { answer }) => {
    const { id, method, result, channel: on } = frame
    if (method === 'public/heartbeat') {
      answer(JSON.stringify({ id, method: 'public/respond-heartbeat' }))
      return []
    }
    if (method !== 'subscribe') return []
    const no = refusal(200, frame)
    if (no) {
      return on ? [{ on, refused: no.said ?? '', kind: no.kind }] : []
    }
    const { subscription = on, channel = '', data } = result ?? {}
    if (!subscription) return []
    const joined: Array<News> =
      id === -1 ? [] : [{ on: subscription, joined: true }]
    return data ? [...joined, ...read({ subscription, channel, data })] : joined
  },
})
