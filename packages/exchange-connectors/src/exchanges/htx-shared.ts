// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What everything at HTX has in common: how a request is written and signed,
 * how a no is spelled, and how its connections talk.
 *
 * It has three generations next to each other. Real accounts answer to the two
 * older ones, whose addresses begin with `/v1`, `/v2` or `/market`. The newest
 * one (`/api/v6`) has the better connections for prices and the practice
 * accounts, and no real account answers to it yet.
 */

import { decimal, writeDecimal } from '../core/decimal'
import { base64, digest, hex, hmacSha256 } from '../core/hmac'
import type {
  AccountFile,
  Ask,
  News,
  Refusal,
  Signature,
  SocketRule,
  Where,
} from '../format'
import type { Key, Market } from '../types'

/** Zeros at the end mean nothing. */
export const plain = (value: string | number | null | undefined): string =>
  writeDecimal(decimal(value || 0))

/** Null where it writes 0 or nothing for "there is none". */
export const above0 = (value: string | number | null | undefined) =>
  Number(value) > 0 ? Number(value) : null

/** The newest generation counts moments in millionths of a second. */
export const momentOf = (micros: string): number =>
  Math.floor(Number(micros) / 1_000)

/** What the newest generation calls a market: BTC-USDT for btcusdt. */
export const newName = ({ own }: Market): string => String(own?.name)
export const idOf = (name: string): string =>
  name.replace('-', '').toLowerCase()

/** Our id for an order, out of the letters this generation takes. */
export const lettersOf = (id: string, letters: RegExp, most: number): string =>
  letters.test(id) && id.length <= most ? id : hex(digest(id).slice(0, 16))

// Requests

export type Fields = Record<string, string | number | undefined>

/** `read` gets what is in `data`, which is where every generation has it. */
export const get = <T>(
  path: string,
  about: Fields,
  read: (data: any) => T,
): Ask<T> => {
  const said = write(
    Object.entries(about).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, String(value)] as [string, string]],
    ),
  )
  return {
    to: said ? `${path}?${said}` : path,
    read: ({ data }) => read(data),
  }
}

export const signed = <T>(
  path: string,
  about: Fields,
  read: (data: any) => T,
): Ask<T> => ({ ...get(path, about, read), signed: true })

/** Something that changes the account. */
export const act = <T>(
  path: string,
  about: object,
  read: (data: any) => T,
  method: 'POST' | 'DELETE' = 'POST',
): Ask<T> => ({
  ...signed(path, {}, read),
  method,
  urgent: true,
  body: JSON.stringify(about),
})

// Signatures

const hostOf = ({ paper }: Where): string =>
  paper ? 'testnet-api.htx.com' : 'api.htx.com'

export const homeOf = (where: Where): string => `https://${hostOf(where)}`

/** As it is signed: the names in order, and capitals in what is escaped. */
const write = (fields: Array<[name: string, value: string]>): string =>
  fields
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join('&')

const secondOf = (at: number): string => new Date(at).toISOString().slice(0, 19)

const seal = (
  key: Key,
  method: string,
  where: Where,
  path: string,
  said: string,
): string =>
  base64(hmacSha256(key.secret, [method, hostOf(where), path, said].join('\n')))

export function sign(
  { to, method = 'GET', body }: Ask<unknown>,
  key: Key,
  at: number,
  where: Where,
): Signature {
  const [path, query = ''] = to.split('?')
  const timestamp = secondOf(at)
  const asked = [...new URLSearchParams(query)]
  const headers = { 'Content-Type': 'application/json' }
  if (path.startsWith('/api/v6')) {
    const said = write([...asked, ['timestamp', timestamp]])
    return {
      to,
      body,
      headers: {
        ...headers,
        'API-KEY': key.apiKey,
        'API-SIGN': seal(key, method, where, path, said),
        'API-TIMESTAMP': timestamp,
      },
    }
  }
  const said = write([
    ...asked,
    ['AccessKeyId', key.apiKey],
    ['SignatureMethod', 'HmacSHA256'],
    ['SignatureVersion', '2'],
    ['Timestamp', timestamp],
  ])
  const signature = seal(key, method, where, path, said)
  return {
    to: `${path}?${said}&${write([['Signature', signature]])}`,
    body,
    // A web page that reads has to ask first when it names this.
    ...(body === undefined ? {} : { headers }),
  }
}

/** What both kinds of account have in common. */
export const common = {
  keyFields: ['apiKey', 'secret'],
  sign,
  // Its practice accounts are at an address that no web page may read.
  needsApp: ({ paper }) => (paper ? 'its practice accounts' : null),
} satisfies Partial<AccountFile>

// Refusals

/** Its words and numbers, by what they mean to whoever asked. */
const KINDS: Array<[kind: Refusal['kind'], codes: Array<string>]> = [
  [
    'key',
    [
      'api-signature-not-valid',
      'api-signature-check-failed',
      'login-required',
      ...['1002', '1003', '12007'],
      ...['111300', '111301', '111800', '111801', '111802', '111803'],
      ...['111804', '111805', '111806', '111807', '111808', '111809'],
    ],
  ],
  ['unlisted', ['base-symbol-error', 'invalid-symbol', '120001']],
  [
    'gone',
    [
      'base-not-found',
      'base-record-invalid',
      'not-found',
      'order-not-found',
      'order-orderstate-error',
      '1007',
      ...['104502', '126001', '126002', '126003'],
    ],
  ],
  ['busy', ['api-limit-exceed', '1006', '110400', '110401']],
  // It may have done it all the same.
  [
    'network',
    [
      'base-request-timeout',
      'base-system-error',
      'gateway-internal-error',
      '500',
      ...['110000', '110200', '110600'],
    ],
  ],
]
const KIND_OF = new Map(
  KINDS.flatMap(([kind, codes]) => codes.map((code) => [code, kind] as const)),
)

/** What it says in words that help nobody. */
const PLAINLY: Record<string, string | undefined> = {
  'order-accountbalance-error':
    'There is not enough in the spot account for this order',
  '121517': 'The account is in a mode that cannot trade coins',
}

const no = (code: string, words: string | undefined, status = 200): Refusal => {
  const said = PLAINLY[code] ?? (words || 'No reason given')
  const kind = /^invalid symbol/i.test(said)
    ? 'unlisted'
    : (KIND_OF.get(code) ?? (status >= 500 ? 'network' : 'refused'))
  return { kind, said: kind === 'key' ? `${said} (${code})` : said }
}

export function refusal(status: number, answer: any): Refusal | null {
  if (answer === null || typeof answer !== 'object') return null
  // The first generation says it in words.
  if (answer.status === 'error') {
    return no(String(answer['err-code']), answer['err-msg'], status)
  }
  const { code, message, msg, data } = answer
  if (code === undefined) return null
  if (typeof code === 'number') {
    if (code !== 200) return no(String(code), message, status)
    // It heard that a stop should go, and there was none.
    return data?.rejected?.length > 0
      ? { kind: 'gone', said: 'It could not be cancelled any more' }
      : null
  }
  // The newest one may say yes to a list and no to what is in it.
  const [first] = Array.isArray(data) ? data : []
  const inside: string = first?.sCode || code
  if (inside === '0') return null
  return no(inside, first?.sMsg || msg, status)
}

// Connections

/** What to listen to, the way the newest generation writes it. */
export type Arg = { channel: string; instId?: string; instType?: string }

/** What it is told, and tells when it says no. */
export const nameOf = ({ channel, instId }: Arg): string =>
  instId ? `${channel} ${instId}` : channel

type NewFrame = {
  id?: string
  event?: string
  code?: string
  msg?: string
  arg?: Arg
  action?: string
  data?: Array<any>
}

const spell = (op: 'subscribe' | 'unsubscribe') => (args: Array<Arg>) =>
  // One in a frame, as a no names the frame and not what it is about.
  args.map((arg) => JSON.stringify({ id: nameOf(arg), op, args: [arg] }))

/** `read` gets what it tells of a topic, by the name of that topic. */
export const newSocket = (
  path: string,
  read: (frame: Required<NewFrame>, on: string) => Array<News>,
): SocketRule => {
  const isPrivate = path.includes('private')
  return {
    url: (where) => `wss://${hostOf(where)}/ws/v6/${path}`,
    // It hangs up after half a minute without one.
    ping: { everyMs: 15_000, frame: () => 'ping' },
    room: 50,
    perFrame: 1,
    pace: { frames: 20, perMs: 1_000 },
    ...(isPrivate
      ? {
          signIn: (key, at, where) => {
            const timestamp = secondOf(at)
            const said = write([['timestamp', timestamp]])
            const mark = seal(key, 'GET', where, `/ws/v6/${path}`, said)
            const args = [{ accessKey: key.apiKey, timestamp, sign: mark }]
            return JSON.stringify({ op: 'login', args })
          },
        }
      : {}),
    join: spell('subscribe'),
    leave: spell('unsubscribe'),
    read: (frame: NewFrame | 'pong') => {
      if (frame === 'pong') return ['pong']
      const { id, event, arg, code = '', msg = '', data } = frame
      if (event === 'login') {
        return code === '0' ? ['ready'] : [{ denied: `${msg} (${code})` }]
      }
      if (event === 'error') {
        if (id) return [{ on: id, refused: msg }]
        return isPrivate ? [{ denied: `${msg} (${code})` }] : []
      }
      if (!arg) return []
      const on = nameOf(arg)
      if (event === 'subscribe') return [{ on, joined: true }]
      return data ? read(frame as Required<NewFrame>, on) : []
    },
  }
}

type OldFrame = {
  action: 'req' | 'sub' | 'unsub' | 'push' | 'ping'
  ch: string
  code?: number
  message?: string
  data?: any
}

/** The connection of an account that answers to the older generations. */
export const oldSocket = (
  read: (data: any, on: string) => Array<News>,
): SocketRule => ({
  url: (where) => `wss://${hostOf(where)}/ws/v2`,
  // It says something every 20 seconds and hangs up when nobody answers.
  silenceMs: 50_000,
  perFrame: 1,
  signIn: (key, at, where) => {
    const timestamp = secondOf(at)
    const said = write([
      ['accessKey', key.apiKey],
      ['signatureMethod', 'HmacSHA256'],
      ['signatureVersion', '2.1'],
      ['timestamp', timestamp],
    ])
    return JSON.stringify({
      action: 'req',
      ch: 'auth',
      params: {
        authType: 'api',
        accessKey: key.apiKey,
        signatureMethod: 'HmacSHA256',
        signatureVersion: '2.1',
        timestamp,
        signature: seal(key, 'GET', where, '/ws/v2', said),
      },
    })
  },
  join: (names: Array<string>) =>
    names.map((ch) => JSON.stringify({ action: 'sub', ch })),
  leave: (names: Array<string>) =>
    names.map((ch) => JSON.stringify({ action: 'unsub', ch })),
  read: (
    { action, ch: on, code, message = '', data }: OldFrame,
    { answer },
  ) => {
    switch (action) {
      case 'ping':
        answer(JSON.stringify({ action: 'pong', data }))
        return []
      case 'req':
        return code === 200 ? ['ready'] : [{ denied: `${message} (${code})` }]
      case 'sub':
        return [code === 200 ? { on, joined: true } : { on, refused: message }]
      case 'push':
        return read(data, on)
      default:
        return []
    }
  },
})
