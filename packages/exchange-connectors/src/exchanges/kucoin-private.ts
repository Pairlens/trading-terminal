// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What every account at KuCoin has in common, and the sockets of accounts.
 *
 * It has two kinds of account. Everybody begins with a classic one, where the
 * money for coins and the money for futures are apart and each has addresses of
 * its own. Whoever wants turns it into a unified one, with one lot of money and
 * other addresses. The same key opens either, and only asking tells which.
 *
 * Its company for Europe is a place of its own for coins: it has the classic
 * account only, and its own address. Prices come from the other one for all.
 */

import { decimal, divide, writeDecimal } from '../core/decimal'
import { isEuropean } from '../core/europe'
import { base64, hmacSha256 } from '../core/hmac'
import {
  HOST,
  above0,
  handedOut,
  olderSocket,
  plain,
  query,
  sideOf,
} from './kucoin-shared'
import type {
  AccountFile,
  Ask,
  News,
  SocketRule,
  Topic,
  Where,
} from '../format'
import type { Key, OrderState, Side, Trigger } from '../types'
import type { Fields, OlderFrame } from './kucoin-shared'

const HOST_EUROPE = 'https://api.kucoin.eu'

const seal = (key: Key, words: string): string =>
  base64(hmacSha256(key.secret, words))

/** Who this is, for something that says `words` at that moment. */
const badge = (key: Key, at: number, words: string) => ({
  key: key.apiKey,
  sign: seal(key, `${at}${words}`),
  timestamp: String(at),
  passphrase: seal(key, key.passphrase),
})

/** What a key is and how it signs, whichever kind of account it opens. */
export const common: Pick<AccountFile, 'keyFields' | 'sign' | 'ownId'> = {
  keyFields: ['apiKey', 'secret', 'passphrase'],
  sign: ({ to, method = 'GET', body }, key, at, { region }) => {
    const path = to.replace(/^https:\/\/[^/]+/, '')
    const who = badge(key, at, `${method}${path}${body ?? ''}`)
    return {
      to:
        to.startsWith(HOST) && isEuropean(region)
          ? `${HOST_EUROPE}${path}`
          : to,
      body,
      headers: {
        'KC-API-KEY': who.key,
        'KC-API-SIGN': who.sign,
        'KC-API-TIMESTAMP': who.timestamp,
        'KC-API-PASSPHRASE': who.passphrase,
        'KC-API-KEY-VERSION': '3',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
    }
  },
  // 40 letters, digits, dashes and underscores.
  ownId: (id) => id.replace(/[^\w-]/g, '').slice(0, 40),
}

/** Reads something of the account. */
export const own = <T>(
  path: string,
  about: Fields,
  weight: number,
  read: (data: any) => T,
): Ask<T> => ({
  to: query(path, about),
  weight,
  signed: true,
  read: ({ data }) => read(data),
})

/** Everybody at its European company has a classic account. */
export const isUnified = ({ region }: Where): Ask<boolean> | null =>
  isEuropean(region)
    ? null
    : own(
        `${HOST}/api/ua/v2/account/mode`,
        {},
        5,
        ({ selfAccountMode }) => selfAccountMode === 'UNIFIED',
      )

/** All the pages of a list, for the addresses that number them. */
export const ownPages = <T>(
  path: string,
  about: Fields,
  weight: number,
  names: { page: string; last: string },
  read: (item: any) => T,
): Ask<Array<T>> => {
  const to = (page: number) => query(path, { ...about, [names.page]: page })
  return {
    to: to(1),
    weight,
    signed: true,
    next: ({ data }) => {
      const page = Number(data[names.page])
      return page < Number(data[names.last]) ? to(page + 1) : null
    },
    read: (pages: Array<{ data: { items: Array<any> | null } }>) =>
      pages.flatMap(({ data }) => (data.items ?? []).map(read)),
  }
}

/** Changes something, and does not wait for its turn. */
export const act = <T>(
  method: 'POST' | 'DELETE',
  path: string,
  about: Fields,
  read: (data: any) => T,
): Ask<T> => ({
  ...(method === 'POST'
    ? { to: path, body: JSON.stringify(about) }
    : { to: query(path, about) }),
  method,
  signed: true,
  urgent: true,
  read: ({ data }) => read(data),
})

// Orders

/** How many places the price of an order that filled in parts gets. */
const PLACES = 12

export const averageOf = (
  money: string | null | undefined,
  size: string | null | undefined,
): string | null =>
  money && size && above0(money) && above0(size)
    ? writeDecimal(divide(decimal(money), decimal(size), PLACES))
    : null

export const priceIf = (type: string, price: string | null | undefined) =>
  type.toLowerCase() === 'limit' && price && above0(price) ? plain(price) : null

/** Whether it waits for the price to rise. */
export const rises = (side: Side, { kind }: Trigger): boolean =>
  (kind === 'target') === (side === 'sell')

export const triggerOf = (
  side: string,
  isUp: boolean,
  at: string | number,
): Trigger => ({
  kind: isUp === (sideOf(side) === 'sell') ? 'target' : 'stop',
  price: plain(at),
})

/** `cancelled` is whether some of it was taken back. */
export const endOf = (cancelled: boolean): OrderState =>
  cancelled ? 'cancelled' : 'filled'

// The sockets of a classic account

const CLASSIC = 'classic'

export const classicTopic = (name: string): Topic => ({
  name,
  ask: name,
  socket: CLASSIC,
})

/** `path` hands out the address, and `read` gets what it says of the account. */
export const classicSocket = (
  path: string,
  read: (frame: OlderFrame) => Array<News>,
): Record<string, SocketRule> => {
  const socket = olderSocket(read)
  const spell = (type: 'subscribe' | 'unsubscribe') => (all: Array<string>) =>
    all.map((topic) =>
      JSON.stringify({
        id: topic,
        type,
        topic,
        privateChannel: 'true',
        response: true,
      }),
    )
  return {
    [CLASSIC]: {
      ...socket,
      url: () => ({ ...handedOut(path), signed: true }),
      join: spell('subscribe'),
      leave: spell('unsubscribe'),
      read: (frame: OlderFrame, line) => {
        if (frame.type === 'ack') return [{ on: `${frame.id}`, joined: true }]
        if (frame.type === 'error' && frame.id?.startsWith('/')) {
          return [{ on: frame.id, refused: String(frame.data) }]
        }
        return socket.read(frame, line)
      },
    },
  }
}

// The socket of a unified account

const UNIFIED = 'unified'

export const unifiedTopic = (channel: string): Topic => ({
  name: channel,
  ask: channel,
  socket: UNIFIED,
})

type UnifiedFrame = {
  id?: string
  op?: string
  message?: string
  result?: boolean | string
  T?: string
  d?: any
}

const VERIFY = 'POST/api/websocket/users/verify'
const SIGN_IN = 'in'

/** `read` gets the news of a channel. */
export const unifiedSocket = (
  read: (channel: string, news: any) => Array<News>,
): Record<string, SocketRule> => {
  const spell =
    (action: 'SUBSCRIBE' | 'UNSUBSCRIBE') => (channels: Array<string>) =>
      channels.map((channel) =>
        JSON.stringify({ id: channel, action, channel, tradeType: 'UNIFIED' }),
      )
  return {
    [UNIFIED]: {
      url: () => 'wss://wsapi-push.kucoin.com',
      ping: { everyMs: 18_000, frame: () => '{"id":"ping","op":"ping"}' },
      signIn: (key, at) => {
        const who = badge(key, at, VERIFY)
        return JSON.stringify({
          id: SIGN_IN,
          op: 'auth',
          'kc-api-key': who.key,
          'kc-api-timestamp': who.timestamp,
          'kc-api-sign': who.sign,
          'kc-api-passphrase': who.passphrase,
        })
      },
      join: spell('SUBSCRIBE'),
      leave: spell('UNSUBSCRIBE'),
      read: ({ id, op, message, result, T, d }: UnifiedFrame) => {
        if (T) return read(T.split('.')[0], d)
        if (op === 'pong') return ['pong']
        if (result === undefined || id === undefined) return []
        const isYes = String(result) === 'true'
        const words = message ?? 'No'
        if (Object.hasOwn(CHANNELS, id)) {
          return [isYes ? { on: id, joined: true } : { on: id, refused: words }]
        }
        // It may answer the first frame with a number of its own.
        return [isYes ? 'ready' : { denied: words }]
      },
    },
  }
}

/** The channels anybody here listens to. */
const CHANNELS = { orderAll: true }
