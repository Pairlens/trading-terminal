// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What an account at Kraken needs for its coins and for its futures: the
 * signature, the key that opens its connection, and what is told there of
 * orders. One key opens both.
 *
 * What is not obvious about it:
 * - Every signature has a number in it that has to be higher than the last one
 *   that arrived. Of two requests sent together the second may get there first,
 *   and then the other one is sent back unread.
 * - A key Kraken does not know locks out everybody at the same internet address
 *   for a while, so nothing here asks a second time with one.
 * - No web page gets in. Its prices are open to them.
 */

import { sha256 } from '@noble/hashes/sha2.js'

import { compare, decimal } from '../core/decimal'
import {
  base64,
  bytesOf,
  digest,
  fromBase64,
  hex,
  hmacSha512,
} from '../core/hmac'
import { writeJson } from '../core/json'
import { fillsOf, joinNews, sumOf } from '../core/order-keeper'
import { troubleWith } from './kraken-refusal'
import { PING, coinOf, plain, timeOf } from './kraken-shared'
import type {
  AccountFile,
  Ask,
  Fill,
  Line,
  News,
  OrderNews,
  Say,
  Signature,
  SocketAddress,
  SocketRule,
} from '../format'
import type { Key, OrderState, Side, Trigger } from '../types'
import type { AssetClass, KrakenFrame } from './kraken-shared'

const HOME = 'https://api.kraken.com'

function secretTrouble({ secret }: Key): string | null {
  try {
    if (fromBase64(secret).length > 0) return null
  } catch {
    // Then it is something else that was pasted.
  }
  return 'That is no secret of Kraken. Theirs is the longer half of a key and is called private key'
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** It keeps our id as a number, so it is written the one way that stays as it is. */
function ownId(id: string): string {
  if (UUID.test(id)) return id
  const bytes = digest(id).slice(0, 16)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return hex(bytes).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}

export type Fields = Record<string, string | undefined>

/** One question about an account. The number that goes with it is added later. */
export const own = <T>(
  path: string,
  about: Fields,
  read: (result: any) => T,
): Ask<T> => ({
  to: `${HOME}/0/private/${path}`,
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(
    Object.entries(about).filter(
      (each): each is [string, string] => each[1] !== undefined,
    ),
  ).toString(),
  signed: true,
  read: ({ result }) => read(result),
})

function together(first: Uint8Array, second: Uint8Array): Uint8Array {
  const both = new Uint8Array(first.length + second.length)
  both.set(first)
  both.set(second, first.length)
  return both
}

function sign(
  { to, headers, body }: Ask<unknown>,
  key: Key,
  at: number,
): Signature {
  const said = `nonce=${at}${body ? `&${body}` : ''}`
  const { pathname, search } = new URL(to, HOME)
  return {
    to,
    body: said,
    headers: {
      ...headers,
      'API-Key': key.apiKey,
      'API-Sign': base64(
        hmacSha512(
          fromBase64(key.secret),
          together(
            bytesOf(`${pathname}${search}`),
            sha256(bytesOf(`${at}${said}`)),
          ),
        ),
      ),
    },
  }
}

const PERMISSIONS: Record<string, string> = {
  'query-funds': 'Query funds',
  'query-open-trades': 'Query open orders & trades',
  'create-ws-token': 'WebSocket interface',
}

/** Names what is switched off, because "Permission denied" does not. */
export const mayDo = (needed: Array<string>) => () =>
  own(
    'GetApiKeyInfo',
    {},
    ({ permissions }: { permissions: Array<string> }) => {
      const missing = needed
        .filter((each) => !permissions.includes(each))
        .map((each) => `"${PERMISSIONS[each]}"`)
      return missing.length === 0
        ? null
        : `This Kraken key may not do all it takes. Switch on ${missing.join(' and ')} for it, on Kraken's page with your API keys`
    },
  )

/** What both accounts have in common. */
export const COMMON = {
  keyFields: ['apiKey', 'secret'],
  keyTrouble: secretTrouble,
  sign,
  inTurn: true,
  needsApp: () => 'its accounts',
  ownId,
} satisfies Partial<AccountFile>

// The connection of an account

/** It opens the door for 15 minutes, and stays good for whoever is inside. */
const TOKEN_EVERY_MS = 10 * 60_000

const doorTo = (url: string): Ask<SocketAddress> =>
  own('GetWebSocketsToken', {}, ({ token }: { token: string }) => ({
    url,
    token,
    againEveryMs: TOKEN_EVERY_MS,
  }))

export type Execution = {
  order_id: string
  exec_type: string
  order_status: string
  timestamp: string
  // The rest is there when it says something new, and may not be otherwise.
  symbol?: string
  side?: Side
  cl_ord_id?: string
  order_type?: string
  order_qty?: number
  /** Of an order in money. */
  cash_order_qty?: number
  limit_price?: number
  triggers?: { price?: number; actual_price?: number }
  cum_qty?: number
  avg_price?: number
  reduce_only?: boolean
  reason?: string
  // Of a trade.
  exec_id?: string
  last_qty?: number
  last_price?: number
  fees?: Array<{ asset: string; qty: number }>
}

const STATES: Record<string, OrderState> = {
  filled: 'filled',
  canceled: 'cancelled',
  expired: 'cancelled',
}
export const stateOf = (status: string): OrderState => STATES[status] ?? 'open'

/** A stop or a target, by the name of the order. */
export function kindOf(type: string): Trigger['kind'] | null {
  if (type.startsWith('take-profit')) return 'target'
  return /^(stop-loss|trailing-stop)/.test(type) ? 'stop' : null
}

/** An order goes at market once it goes, unless its name says otherwise. */
export const isLimit = (type: string): boolean =>
  type === 'iceberg' || type.endsWith('limit')

/** What it says when somebody took it back, which is no reason. */
const OWN_DOING = /^user (requested|cancell?ed)$|^cancelled by user$/i
export const reasonOf = (reason: string | undefined | null): string | null =>
  reason && !OWN_DOING.test(reason) ? reason : null

const some = (value: number | undefined): string | undefined =>
  value === undefined ? undefined : plain(value)
const above0 = (value: number | undefined): string | undefined =>
  value !== undefined && value > 0 ? plain(value) : undefined

type Known = { symbol: string; side: Side }

/** An order as one of these tells it. Null when it is about nobody knows what. */
export function order(raw: Execution, known?: Known): OrderNews | null {
  const { symbol = known?.symbol, side = known?.side } = raw
  if (symbol === undefined || side === undefined) return null
  const { order_type: type, cash_order_qty: money } = raw
  const kind = type === undefined ? null : kindOf(type)
  const at = above0(raw.triggers?.actual_price) ?? above0(raw.triggers?.price)
  const state = stateOf(raw.order_status)
  const ts = timeOf(raw.timestamp)
  const isNew = raw.exec_type === 'new' || raw.exec_type === 'pending_new'
  return {
    id: raw.order_id,
    marketId: symbol,
    side,
    ownId: raw.cl_ord_id,
    ...(type === undefined
      ? {}
      : {
          type: isLimit(type) ? ('limit' as const) : ('market' as const),
          price: isLimit(type) ? above0(raw.limit_price) : null,
        }),
    ...(kind && at ? { trigger: { kind, price: at } } : {}),
    // One in money has no size in coins until it has bought some.
    size: money ? some(raw.cum_qty) : some(raw.order_qty),
    filled: some(raw.cum_qty),
    averagePrice: above0(raw.avg_price),
    reduceOnly: raw.reduce_only,
    state,
    ...(state === 'cancelled' ? { why: reasonOf(raw.reason) } : {}),
    ...(isNew ? { createdAt: ts } : {}),
    updatedAt: ts,
  }
}

export function fill(raw: Execution, known?: Known): Fill | null {
  const { symbol = known?.symbol, side = known?.side } = raw
  if (raw.exec_type !== 'trade' || !raw.exec_id) return null
  if (symbol === undefined || side === undefined) return null
  const paid = raw.fees?.length === 1 ? raw.fees[0] : null
  return {
    id: raw.exec_id,
    orderId: raw.order_id,
    ownId: raw.cl_ord_id ?? null,
    marketId: symbol,
    side,
    price: plain(raw.last_price as number),
    size: plain(raw.last_qty as number),
    fee: paid
      ? { amount: plain(paid.qty), currency: coinOf(paid.asset) }
      : null,
    ts: timeOf(raw.timestamp),
  }
}

const isThere = <T>(each: T | null): each is T => each !== null

/** What the last trades say of the orders they were for. */
function traded(all: Array<Execution>, open: Set<string>): Array<OrderNews> {
  const tradesOf = fillsOf(all.map((raw) => fill(raw)).filter(isThere))
  const orders = joinNews(all.map((raw) => order(raw)).filter(isThere))
  return orders.map((each) => {
    const sum = sumOf(tradesOf(each))
    // Some of its trades may be older than all that are told of.
    const isAll =
      sum !== null && compare(sum.filled, decimal(each.filled ?? '0')) >= 0
    const isOver = each.state === 'open' && !open.has(each.id)
    return {
      ...each,
      ...(isOver ? { state: 'cancelled' as const, why: null } : {}),
      ...(isAll ? { averagePrice: sum.averagePrice, fee: sum.fee } : {}),
    }
  })
}

/** All that is open, and in a second piece what was traded last. */
function snapshot(on: string, all: Array<Execution>): Array<News> {
  const orders = all
    .filter((raw) => raw.exec_type !== 'trade')
    .map((raw) => order(raw))
    .filter(isThere)
  const trades = all.filter((raw) => raw.exec_type === 'trade')
  const open = new Set(orders.map(({ id }) => id))
  return [
    { on, orders, whole: true },
    { on, orders: traded(trades, open) },
  ]
}

const remember = (
  all: Array<Execution>,
  { notes }: Pick<Line, 'notes'>,
): void => {
  for (const { order_id: id, symbol, side } of all) {
    if (symbol && side) notes.set(id, { symbol, side } satisfies Known)
  }
}

/** Later messages about an order may only have its number. */
function changes(
  on: string,
  all: Array<Execution>,
  { notes }: Line,
): Array<News> {
  const read = all.map((raw) => {
    const { order_id: id } = raw
    remember([raw], { notes })
    const known = notes.get(id) as Known | undefined
    const told = [order(raw, known), fill(raw, known)] as const
    if (stateOf(raw.order_status) !== 'open') notes.delete(id)
    return told
  })
  return [
    {
      on,
      orders: read.map(([each]) => each).filter(isThere),
      fills: read.map(([, each]) => each).filter(isThere),
    },
  ]
}

/** What opened the door has run out, and the next connection gets another one. */
const TOO_LATE = /invalid session|token.*expired/i

/** What the account's connection is asked for. Its name says it. */
export const EXECUTIONS = 'executions'

type Channel = { channel: string } & Record<string, unknown>

/**
 * `more` reads the channels that only one of the two has. A channel is told of
 * under its name, and there is one of each on a connection.
 */
export const accountSocket = (
  url: string,
  kind: AssetClass,
  more: (frame: KrakenFrame) => Array<News> = () => [],
): SocketRule => {
  const spell =
    (method: string) =>
    (asks: Array<Channel>, { token }: { token: string }): Array<string> =>
      asks.map((about) =>
        JSON.stringify({
          method,
          params: {
            // It only wants to hear what to stop, and nothing of how.
            ...(method === 'subscribe' ? about : { channel: about.channel }),
            ...(kind === 'spot' ? {} : { asset_class: kind }),
            token,
          },
        }),
      )
  return {
    url: () => doorTo(url),
    ping: PING,
    join: spell('subscribe'),
    leave: spell('unsubscribe'),
    read: (frame: KrakenFrame, line) => {
      const { method, channel, success, error, result, req_id: number } = frame
      if (method === 'pong') return ['pong']
      if (method !== undefined) {
        if (number !== undefined) return [{ answers: number, said: frame }]
        // Coins say what it is about in one place and futures in another.
        const on = channel ?? result?.channel
        if (method !== 'subscribe' || !on) return []
        if (success) return [{ on, joined: true }]
        const said = error ?? 'It did not say why'
        if (TOO_LATE.test(said)) return [{ lost: said }]
        return [{ on, refused: said, kind: troubleWith(said) }]
      }
      if (channel !== EXECUTIONS || !frame.data) return more(frame)
      if (frame.type !== 'snapshot') return changes(channel, frame.data, line)
      remember(frame.data, line)
      return snapshot(channel, frame.data)
    },
  }
}

/** Something said on the connection of an account, with an answer to it. */
export const say = <T>(
  method: string,
  about: Record<string, unknown>,
  read: (result: any) => T,
): Say<T> => ({
  socket: 'account',
  frame: (number, { token }) =>
    writeJson({ method, params: { ...about, token }, req_id: number }),
  read: ({ result }) => read(result),
})
