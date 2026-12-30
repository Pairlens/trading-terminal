// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What MEXC's prices and its accounts have in common: how a request is written
 * and signed, how a no is spelled, and how its connections talk.
 */

import { decimal, writeDecimal } from '../core/decimal'
import { digest, hex, hmacSha256 } from '../core/hmac'
import { Packed } from '../core/protobuf'
import type { Ask, News, Refusal, Signature, SocketRule } from '../format'
import type { Key, Market } from '../types'

export const HOST = 'https://api.mexc.com'

export const get = <T>(
  path: string,
  weight: number,
  read: (answer: any) => T,
): Ask<T> => ({ to: `/api/v3${path}`, weight, read })

/** Some of its names have brackets in them, and some are written in Chinese. */
export const named = (symbol: string): string =>
  `symbol=${encodeURIComponent(symbol)}`

/** Zeros at the end mean nothing: 0.0100 is 0.01. */
export const plain = (text: string): string => writeDecimal(decimal(text))

/** A price or a size of nothing is how it says that there is none. */
export const above0 = (text: string | null | undefined): number | null =>
  Number(text) > 0 ? Number(text) : null

/** What it calls STEPN is GMT everywhere else. Held by price, 30 December 2026. */
export const coinOf = (theirs: string): string =>
  theirs === 'STEPN' ? 'GMT' : theirs

// Refusals

const ABOUT_KEY = new Set([
  401, 602, 10072, 700001, 700002, 700006, 700007, 730706,
])
const NOT_THERE = new Set([-2011, -2013])
const UNLISTED = new Set([-1121, 10007, 30014, 30021])
const CLOCK = new Set([10073, 700003])
/** Its server had trouble, so an order may be there all the same. */
const NOBODY_KNOWS = new Set([500, 503, 504, 20002])
const TOO_OFTEN = 429
const NO_KEY = 'api key required'

export function refusal(status: number, answer: any): Refusal | null {
  const code: unknown = answer?.code
  if (typeof code !== 'number' || code === 0 || code === 200) return null
  const said: string | undefined = answer.msg || undefined
  if (UNLISTED.has(code)) return { kind: 'unlisted', said }
  if (NOT_THERE.has(code)) return { kind: 'gone', said }
  if (code === TOO_OFTEN || status === 429) return { kind: 'busy', said }
  if (NOBODY_KNOWS.has(code) || status >= 500) return { kind: 'network', said }
  if (ABOUT_KEY.has(code) || said === NO_KEY) {
    return { kind: 'key', said: `${said} (${code})` }
  }
  if (CLOCK.has(code)) {
    return { kind: 'refused', said: `${said}. The clock of this device is off` }
  }
  return { kind: 'refused', said: said ?? `No reason given (${code})` }
}

// Signatures

/** How long after we sent it a request may still arrive. */
const LATE_MS = 5_000

/** Everything goes into the address, orders too, and the signature last. */
export function signed(
  { to, headers }: Pick<Ask<unknown>, 'to' | 'headers'>,
  key: Key,
  at: number,
): Signature {
  const [path, said = ''] = to.split('?')
  const all = `${said}${said && '&'}recvWindow=${LATE_MS}&timestamp=${at}`
  return {
    to: `${path}?${all}&signature=${hex(hmacSha256(key.secret, all))}`,
    headers: {
      ...headers,
      'X-MEXC-APIKEY': key.apiKey,
      // What a form would send is refused, body or not.
      'Content-Type': 'application/json',
    },
  }
}

type Fields = Record<string, string | number | undefined>

export const own = <T>(
  path: string,
  about: Fields,
  weight: number,
  read: (answer: any) => T,
): Ask<T> => {
  const query = Object.entries(about)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
    .join('&')
  return {
    ...get(query ? `${path}?${query}` : path, weight, read),
    signed: true,
  }
}

/** Something that changes the account. */
export const act = <T>(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  about: Fields,
  read: (answer: any) => T,
): Ask<T> => ({ ...own(path, about, 1, read), method, urgent: true })

/** Nobody says how long it may be. 32 letters and digits is what its own have. */
export const ownId = (id: string): string =>
  /^[\w-]{1,32}$/.test(id) ? id : hex(digest(id).slice(0, 16))

/** What only MEXC's markets have to say. See `market` in `mexc.ts`. */
export type Own = {
  /** How far from the last price a limit order may be, as a fraction. */
  band: number
  /** It takes no market orders on this one. */
  onlyLimit?: true
}
export const ownOf = ({ own: of }: Market): Own => of as unknown as Own

// Connections

/**
 * The numbers of the fields in its messages, from
 * https://github.com/mexcdevelop/websocket-proto and held against live ones.
 * Every message is an envelope with one of the others in it.
 */
export const ENVELOPE = {
  channel: 1,
  symbol: 3,
  sentAt: 6,
  order: 304,
  deal: 306,
  candle: 308,
  day: 309,
  book: 313,
  best: 315,
} as const

const REFUSED = /Not Subscribed successfully! \[([^\]]*)\]/
const NAMES = /spot@[^,\]]+/g

/** One answer for everything that was asked in one frame, as a sentence. */
function answered(msg: string): Array<News> {
  const refused = new Set(REFUSED.exec(msg)?.[1].split(','))
  return (msg.match(NAMES) ?? []).map((on) =>
    refused.has(on)
      ? { on, refused: 'Not subscribed successfully' }
      : { on, joined: true },
  )
}

const spell = (method: string) => (params: Array<string>) => [
  JSON.stringify({ method, params }),
]

/** Its answers are JSON, and everything else it says is packed. */
export const socket = (
  url: SocketRule['url'],
  news: (message: Packed, on: string) => News | null,
): SocketRule => ({
  url,
  // It hangs up after a minute without anything to say.
  ping: { everyMs: 20_000, frame: () => '{"method":"PING"}' },
  room: 30,
  join: spell('SUBSCRIPTION'),
  leave: spell('UNSUBSCRIPTION'),
  read: (frame: Uint8Array | { msg?: string }) => {
    if (!(frame instanceof Uint8Array)) {
      const { msg = '' } = frame
      return msg === 'PONG' ? ['pong'] : answered(msg)
    }
    const message = new Packed(frame)
    const said = news(message, message.text(ENVELOPE.channel))
    return said ? [said] : []
  },
})
