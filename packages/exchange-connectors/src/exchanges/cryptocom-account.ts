// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Crypto.com, for coins.
 *
 * What is not obvious about it:
 * - The answer to an order only says that it arrived. Whether the market took it
 *   comes later, as news about the order.
 * - Orders go over the connection of the account. There a web page can read a
 *   no. Of what it asks by request it only gets to see a yes.
 * - What waits for a trigger is kept apart, with lists, numbers and news of its
 *   own. When its price comes an ordinary order is placed, with another number,
 *   which it calls `exchange_order_id`. So that nobody takes the number of one
 *   kind for that of the other, ours has a word in front of it.
 * - A trigger goes by an average over several exchanges unless told otherwise.
 *   Here it is told to go by the last price, the one on the chart.
 * - It does not say whether a fee is written with a minus. A fee is something
 *   paid, unless its rate is below zero.
 * - A key that may trade only works from the internet addresses it was made for.
 * - It has a field for the mark of whoever brings an order (`broker_id`), and
 *   nothing here fills it in.
 */

import { decimal, minus, writeDecimal } from '../core/decimal'
import { hex, hmacSha256 } from '../core/hmac'
import { above0, plainly, refusal, socket, spell } from './cryptocom-shared'
import type {
  AccountFile,
  Ask,
  News,
  OrderNews,
  OrderOut,
  Placed,
  Say,
  SocketRule,
} from '../format'
import type { Key, OrderState, TriggerKind } from '../types'
import type { Frame } from './cryptocom-shared'

type RawOrder = {
  order_id: string | number
  client_oid?: string
  order_type: string
  side: 'BUY' | 'SELL'
  instrument_name: string
  /** In coins. A purchase for so much money may have none. */
  quantity?: string
  limit_price?: string
  avg_price?: string
  cumulative_quantity?: string
  cumulative_fee?: string
  fee_instrument_name?: string
  maker_fee_rate?: string
  status: string
  /** A number. 0 when all is well. */
  reason?: string | number
  create_time: string | number
  update_time?: string | number
  // Only of one that waits for its trigger, or did.
  ref_price?: string
  reject_reason?: string
  exchange_order_id?: string | number
}
type RawMoney = {
  instrument_name: string
  quantity: string
  reserved_qty?: string
}

/** What is said with a request. Every value is text. */
type Fields = Record<string, string | Array<string> | undefined>

// Reading

const STATES: Record<string, OrderState | undefined> = {
  FILLED: 'filled',
  CANCELED: 'cancelled',
  EXPIRED: 'cancelled',
  REJECTED: 'refused',
}

const KINDS: Record<string, TriggerKind | undefined> = {
  STOP_LOSS: 'stop',
  STOP_LIMIT: 'stop',
  TAKE_PROFIT: 'target',
  TAKE_PROFIT_LIMIT: 'target',
}

/** In front of the number of an order that waits, or did. */
const WAITS = 'advanced-'

/** Which of the two kinds an order is, by the number we gave it. */
const placeOf = (id: string) =>
  id.startsWith(WAITS)
    ? { path: 'advanced/', number: id.slice(WAITS.length) }
    : { path: '', number: id }

const plain = (value: string | undefined): string =>
  writeDecimal(decimal(value || 0))

function order(raw: RawOrder, waits: boolean): OrderNews {
  const isLimit = raw.order_type.includes('LIMIT')
  const kind = KINDS[raw.order_type]
  const filled = plain(raw.cumulative_quantity)
  const hasTraded = above0(filled) !== null
  const became = above0(String(raw.exchange_order_id ?? ''))
    ? String(raw.exchange_order_id)
    : null
  // One for so much money is over when a crumb of it is left that buys nothing.
  const isSpent = hasTraded && above0(raw.quantity) === null
  const told = STATES[raw.status] ?? 'open'
  const state = told === 'cancelled' && isSpent ? 'filled' : told
  const rate = Number(raw.maker_fee_rate ?? 0)
  const createdAt = Number(raw.create_time)
  return {
    id: `${waits ? WAITS : ''}${raw.order_id}`,
    ownId: raw.client_oid || undefined,
    marketId: raw.instrument_name,
    side: raw.side === 'SELL' ? 'sell' : 'buy',
    type: isLimit ? 'limit' : 'market',
    price: isLimit ? plain(raw.limit_price) : null,
    ...(kind && raw.ref_price
      ? { trigger: { kind, price: plain(raw.ref_price) } }
      : {}),
    size: isSpent ? filled : plain(raw.quantity),
    filled,
    averagePrice: hasTraded ? plain(raw.avg_price) : null,
    ...(hasTraded && raw.cumulative_fee && raw.fee_instrument_name && rate >= 0
      ? {
          fee: {
            amount: plain(raw.cumulative_fee).replace('-', ''),
            currency: raw.fee_instrument_name,
          },
        }
      : {}),
    ...(became === null ? {} : { nowId: became }),
    // One that is over and bought nothing went on under its other number.
    ...(became !== null && !hasTraded && /filled|cancelled/.test(state)
      ? {}
      : { state }),
    ...(state === 'refused'
      ? { why: plainly(raw.reject_reason) ?? plainly(raw.reason) }
      : {}),
    createdAt,
    updatedAt: Number(raw.update_time ?? createdAt),
  }
}

const ORDERS = 'user.order'
const WAITING = 'user.advance.order'
/** Its manual spells that name in two ways. */
const WAITING_TOO = 'user.advanced.order'

function read(on: string, data: Array<RawOrder>): Array<News> {
  const waits = on === WAITING || on === WAITING_TOO
  return data.length > 0
    ? [
        {
          on: waits ? WAITING : ORDERS,
          orders: data.map((raw) => order(raw, waits)),
        },
      ]
    : []
}

// Signing

/** The names in order, each with its value, and nothing in between. */
const flat = (fields: Fields): string =>
  Object.keys(fields)
    .sort()
    .map((name) => `${name}${[fields[name]].flat().join('')}`)
    .join('')

function seal(method: string, params: Fields, key: Key, at: number) {
  const { apiKey, secret } = key
  const said = `${method}${at}${apiKey}${flat(params)}${at}`
  return {
    id: at,
    method,
    api_key: apiKey,
    nonce: at,
    sig: hex(hmacSha256(secret, said)),
  }
}

/** One question about the account. The signature is added when it leaves. */
const ask = <T>(
  what: string,
  about: Fields,
  read: (result: any) => T,
): Ask<T> => ({
  to: `/private/${what}`,
  method: 'POST',
  body: JSON.stringify(about),
  signed: true,
  read: ({ result }) => read(result),
})

/** Something that changes the account, on its connection. */
const say = <T>(
  what: string,
  about: Fields,
  read: (result: any) => T,
): Say<T> => ({
  socket: 'account',
  frame: (id) =>
    JSON.stringify({
      id,
      method: `private/${what}`,
      params: about,
      nonce: Date.now(),
    }),
  read: ({ result }) => read(result),
})

const user = socket('user', ({ subscription, data }) =>
  read(subscription, data),
)

export const cryptocomAccountSocket: SocketRule = {
  ...user,
  perFrame: 1,
  signIn: (key, at) => JSON.stringify(seal('public/auth', {}, key, at)),
  read: (frame: Frame, line) => {
    const { id, method, channel } = frame
    if (method === 'public/auth') {
      const no = refusal(200, frame)
      return no ? [{ denied: no.said ?? '' }] : ['ready']
    }
    if (method?.startsWith('private/')) return [{ answers: id, said: frame }]
    if (method === 'subscribe' && channel === WAITING && frame.code) {
      line.answer(spell('subscribe', [WAITING_TOO]))
      return []
    }
    return user
      .read(frame, line)
      .map((news) =>
        typeof news === 'object' && 'on' in news && news.on === WAITING_TOO
          ? { ...news, on: WAITING }
          : news,
      )
  },
}

// Orders

const TYPES: Record<TriggerKind, Record<OrderOut['type'], string>> = {
  stop: { market: 'STOP_LOSS', limit: 'STOP_LIMIT' },
  target: { market: 'TAKE_PROFIT', limit: 'TAKE_PROFIT_LIMIT' },
}

const number = ({ order_id: id }: { order_id: string | number }): string => {
  if (!id) throw new Error('An order without a number')
  return String(id)
}

/** How long ago the first of the past orders may be. */
const PAST_MS = 30 * 86_400_000
const MOST = '100'

const past = (path: string, waits: boolean): Ask<Array<OrderNews>> => {
  const read = ({ data }: { data: Array<RawOrder> }) =>
    data.map((raw) => order(raw, waits))
  const since = Date.now() - PAST_MS
  return {
    ...ask(path, { start_time: String(since), limit: MOST }, read),
    // It tells of the last day to whoever names no day.
    orElse: () => ask(path, { limit: MOST }, read),
  }
}

const list = (path: string, waits: boolean): Ask<Array<OrderNews>> =>
  ask(path, {}, ({ data }: { data: Array<RawOrder> }) =>
    data.map((raw) => order(raw, waits)),
  )

const both = (lists: Array<Array<OrderNews>>) => lists.flat()

export const cryptocomAccount: AccountFile = {
  keyFields: ['apiKey', 'secret'],
  sign: ({ to, body }, key, at) => {
    const params: Fields = JSON.parse(String(body))
    return {
      to,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...seal(to.slice(1), params, key, at), params }),
    }
  },
  hidesNo: true,

  ownId: (id) => id.replace(/[^\w-]/g, '').slice(0, 36),
  takesMoney: ({ type, side, hasTrigger }) =>
    type === 'market' && side === 'buy' && !hasTrigger,

  place: (out) => {
    const { market, side, type, size, isMoney, price, trigger } = out
    return say(
      `${trigger ? 'advanced/' : ''}create-order`,
      {
        instrument_name: market.id,
        side: side.toUpperCase(),
        type: trigger ? TYPES[trigger.kind][type] : type.toUpperCase(),
        ...(isMoney ? { notional: size } : { quantity: size }),
        ...(type === 'limit' && price !== null ? { price } : {}),
        client_oid: out.id,
        ...(out.postOnly ? { exec_inst: ['POST_ONLY'] } : {}),
        ...(type === 'limit' ? { time_in_force: 'GOOD_TILL_CANCEL' } : {}),
        ...(trigger
          ? { ref_price: trigger.price, ref_price_type: 'LAST_PRICE' }
          : // With the money that is there, and none that is borrowed.
            { spot_margin: 'SPOT' }),
      },
      (said): Placed => ({ id: `${trigger ? WAITS : ''}${number(said)}` }),
    )
  },
  cancel: (_, id) => {
    const { path, number: order_id } = placeOf(id)
    return [say(`${path}cancel-order`, { order_id }, () => {})]
  },
  order: (_, which) => {
    const find = (path: string, about: Fields) =>
      ask(`${path}get-order-detail`, about, (raw: RawOrder | null) =>
        raw?.order_id ? order(raw, path !== '') : null,
      )
    if ('ownId' in which) {
      const about = { client_oid: which.ownId }
      return [find('', about), find('advanced/', about)]
    }
    const { path, number: order_id } = placeOf(which.id)
    return [find(path, { order_id })]
  },
  openOrders: () => ({
    asks: [
      list('advanced/get-open-orders', true),
      list('get-open-orders', false),
    ],
    read: both,
  }),
  pastOrders: () => ({
    asks: [
      past('advanced/get-order-history', true),
      past('get-order-history', false),
    ],
    read: both,
  }),
  watch: () =>
    [ORDERS, WAITING].map((name) => ({ name, ask: name, socket: 'account' })),

  balances: () => ({
    asks: [
      ask('user-balance', {}, ({ data }) =>
        data.flatMap(
          ({ position_balances: all = [] }: Record<string, Array<RawMoney>>) =>
            all,
        ),
      ),
    ],
    read: ([all]: [Array<RawMoney>]) =>
      all
        .filter(({ quantity }) => above0(quantity) !== null)
        .map(({ instrument_name: currency, quantity, reserved_qty }) => {
          const free = minus(decimal(quantity), decimal(reserved_qty || 0))
          return {
            currency,
            total: plain(quantity),
            available: writeDecimal(free.digits > 0n ? free : decimal(0)),
          }
        }),
  }),
}
