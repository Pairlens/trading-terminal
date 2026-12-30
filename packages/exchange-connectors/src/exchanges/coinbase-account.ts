// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Coinbase, through its Advanced Trade API.
 *
 * What is not obvious about it:
 * - It hands out keys of two kinds. The secret of one is a PEM and signs with
 *   ECDSA, that of the other is 64 bytes in Base64 and signs with Ed25519, the
 *   one it recommends by now. Both work everywhere here.
 * - A signature is a token of two minutes for one address, so every request has
 *   one of its own. The one that opens the connection names no address.
 * - An order that is refused is answered with a status of 200, and so is one
 *   that could not be cancelled.
 * - Nothing goes at market once its trigger is reached. Only a pair does nearly:
 *   its stop sells with a limit 5% under it.
 * - An order that uses an id again is answered with the first one that had it.
 *   There is no way to ask for an order by that id, so it is looked for in the
 *   list of the last day.
 * - Its connection for accounts says nothing for minutes, so we ask for a
 *   heartbeat too. It numbers what it sends, and a number that is left out is a
 *   message that got lost.
 * - What it tells there of a stop is not on which side of the price it waits,
 *   and of a market order not whether its size was in money. What is left out
 *   here for that reason is asked for.
 * - In Europe it may keep a list of orders to itself until somebody proves who
 *   they are, which only works on its page. Such a list comes empty, and a word
 *   next to it says so.
 * - It has no test network. The one it calls a sandbox gives everybody the same
 *   made-up answers. So a paper account has its orders looked over.
 */

import { ed25519 } from '@noble/curves/ed25519.js'
import { p256 } from '@noble/curves/nist.js'

import { base64, bytesOf, fromBase64, hex } from '../core/hmac'
import { decimal, plus, writeDecimal } from '../core/decimal'
import type { TroubleKind } from '../errors'
import type {
  AccountFile,
  Ask,
  Line,
  News,
  OrderNews,
  OrderOut,
  Refusal,
  Signature,
  SocketRule,
} from '../format'
import type { Balance, Key, OrderState, Side, TriggerKind } from '../types'

export const BROKERAGE = 'https://api.coinbase.com/api/v3/brokerage'

// Keys

type Signs = { alg: 'ES256' | 'EdDSA'; sign: (text: string) => Uint8Array }

/** What comes right before the 32 bytes of the key, in a PEM of each kind. */
const BEFORE_KEY = {
  ES256: [0x02, 0x01, 0x01, 0x04, 0x20],
  EdDSA: [0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20],
}
const KEY_BYTES = 32

function keyIn(bytes: Uint8Array, before: Array<number>): Uint8Array | null {
  const at = bytes.findIndex((_, from) =>
    before.every((byte, i) => bytes[from + i] === byte),
  )
  const from = at + before.length
  const key = bytes.slice(from, from + KEY_BYTES)
  return at >= 0 && key.length === KEY_BYTES ? key : null
}

/** The key, and as a rule its public half behind it, which has to fit. */
function plainKey(bytes: Uint8Array): Uint8Array | null {
  const seed = bytes.slice(0, KEY_BYTES)
  if (bytes.length === KEY_BYTES) return seed
  if (bytes.length !== 2 * KEY_BYTES) return null
  const open = ed25519.getPublicKey(seed)
  return open.every((byte, i) => bytes[KEY_BYTES + i] === byte) ? seed : null
}

/**
 * Reads the secret as it was pasted: with its line breaks, without them, or
 * with "\n" spelled out, as it is in the file Coinbase lets people download.
 */
function readSecret(secret: string): Signs | null {
  const isPem = secret.includes('-----BEGIN')
  let bytes: Uint8Array
  try {
    bytes = fromBase64(
      secret.replace(/-----[^-]+-----/g, '').replace(/\\[nr]|[\s"',]/g, ''),
    )
  } catch {
    return null
  }
  const seed = isPem ? keyIn(bytes, BEFORE_KEY.EdDSA) : plainKey(bytes)
  if (seed) {
    return { alg: 'EdDSA', sign: (text) => ed25519.sign(bytesOf(text), seed) }
  }
  const key = isPem ? keyIn(bytes, BEFORE_KEY.ES256) : null
  if (!key || !p256.utils.isValidSecretKey(key)) return null
  return { alg: 'ES256', sign: (text) => p256.sign(bytesOf(text), key) }
}

function keyTrouble({ secret }: Key): string | null {
  return readSecret(secret)
    ? null
    : 'That is no secret of Coinbase. Theirs is a long line that ends in "==", or a text that begins with "-----BEGIN EC PRIVATE KEY-----"'
}

const forUrl = (bytes: Uint8Array): string =>
  base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Good for two minutes, and for one address when it names one. */
export function tokenFor(
  { apiKey, secret }: Key,
  at: number,
  uri?: string,
): string {
  const signs = readSecret(secret)
  if (!signs) throw new Error('That is no secret of Coinbase')
  const now = Math.floor(at / 1_000)
  const said = [
    {
      alg: signs.alg,
      typ: 'JWT',
      kid: apiKey,
      nonce: hex(crypto.getRandomValues(new Uint8Array(16))),
    },
    { iss: 'cdp', sub: apiKey, nbf: now, exp: now + 120, uri },
  ]
    .map((part) => forUrl(bytesOf(JSON.stringify(part))))
    .join('.')
  return `${said}.${forUrl(signs.sign(said))}`
}

function sign(ask: Ask<unknown>, key: Key, at: number): Signature {
  const { host, pathname } = new URL(ask.to)
  const token = tokenFor(key, at, `${ask.method ?? 'GET'} ${host}${pathname}`)
  return {
    to: ask.to,
    body: ask.body,
    headers: { ...ask.headers, Authorization: `Bearer ${token}` },
  }
}

// What it says when it will not

/** 'PREVIEW_INSUFFICIENT_FUND' is for machines. */
const inWords = (code: string): string =>
  code
    .replace(/^PREVIEW_/, '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^./, (first) => first.toUpperCase())

const isNoReason = (code: string | undefined): boolean =>
  !code || code.startsWith('UNKNOWN') || code.endsWith('UNSPECIFIED')

/** The ones that are not simply a no. */
const KINDS: Record<string, TroubleKind> = {
  NOT_FOUND: 'gone',
  UNKNOWN_CANCEL_ORDER: 'gone',
  ORDER_IS_FULLY_FILLED: 'gone',
  INVALID_PRODUCT_ID: 'unlisted',
  PREVIEW_INVALID_PRODUCT_ID: 'unlisted',
  GEOFENCING_RESTRICTION: 'region',
  PREVIEW_GEOFENCING_RESTRICTION: 'region',
}

/** Somebody pressed it twice, and the first one is on its way. */
const IS_CANCELLED = 'DUPLICATE_CANCEL_REQUEST'

const KEPT_BACK =
  'It keeps the orders of this account to itself until you confirm who you are on its own page'
const isKeptBack = (answer: any): boolean =>
  answer?.proof_token_required === true && Array.isArray(answer.orders)

export function refusal(status: number, answer: any): Refusal | null {
  const said = (
    code: string,
    ...words: Array<string | undefined>
  ): Refusal => ({
    kind: KINDS[code] ?? 'refused',
    said: words.find((each) => each) ?? inWords(code),
  })
  if (status === 200) {
    if (answer?.success === false) {
      const no = answer.error_response ?? {}
      const code =
        [no.new_order_failure_reason, no.error, no.preview_failure_reason].find(
          (each) => !isNoReason(each),
        ) ?? 'NOT_TAKEN'
      return said(code, no.error_details, no.message)
    }
    const [first] = answer?.results ?? []
    if (first?.success === false && first.failure_reason !== IS_CANCELLED) {
      return said(first.failure_reason)
    }
    const [wrong] = answer?.errs ?? []
    if (wrong) return said(wrong)
    return isKeptBack(answer) && answer.orders.length === 0
      ? { kind: 'refused', said: KEPT_BACK }
      : null
  }
  // Its prices come from another machine, which only has a message.
  if (status === 404) {
    return answer?.error
      ? said('NOT_FOUND', answer.error_details, answer.message)
      : { kind: 'unlisted', said: answer?.message }
  }
  return status === 400 && answer
    ? said(answer.error ?? '', answer.error_details, answer.message)
    : null
}

// Orders

type Configuration = {
  base_size?: string
  quote_size?: string
  limit_price?: string
  post_only?: boolean
  stop_price?: string
  stop_direction?: string
  stop_trigger_price?: string
}
type RawOrder = {
  order_id: string
  client_order_id: string
  product_id: string
  side: 'BUY' | 'SELL'
  status: string
  order_configuration: Record<string, Configuration> | null
  created_time: string
  last_update_time?: string
  last_fill_time?: string | null
  filled_size: string
  average_filled_price: string
  total_fees: string
  reject_reason?: string
  reject_message?: string
  cancel_message?: string
}

const STATES: Record<string, OrderState> = {
  FILLED: 'filled',
  CANCELLED: 'cancelled',
  EXPIRED: 'cancelled',
  FAILED: 'refused',
}
const stateOf = (status: string): OrderState => STATES[status] ?? 'open'

const sideOf = (raw: string): Side => (raw === 'BUY' ? 'buy' : 'sell')

const above0 = (text: string | undefined): string | null =>
  text && Number(text) > 0 ? text : null

/** What it says when somebody took it back, which is no reason. */
const OWN_DOING = /^user requested cancel/i
const reasonOf = (...said: Array<string | undefined>): string | null => {
  const reason = said.find(
    (each) => !isNoReason(each) && !OWN_DOING.test(each!),
  )
  if (!reason) return null
  return /^[A-Z_]+$/.test(reason) ? inWords(reason) : reason
}

const UP = 'STOP_DIRECTION_STOP_UP'
const DOWN = 'STOP_DIRECTION_STOP_DOWN'
/** Buying waits for a stop above the price, selling for one below. */
const rises = (side: Side, kind: TriggerKind): boolean =>
  (side === 'buy') === (kind === 'stop')

function waitsFor(side: Side, all: Configuration): Partial<OrderNews> {
  if (all.stop_trigger_price) {
    return {
      type: 'market',
      price: null,
      trigger: { kind: 'stop', price: all.stop_trigger_price },
      otherTrigger: { kind: 'target', price: all.limit_price ?? '0' },
    }
  }
  if (!all.stop_price) return {}
  const isStop = (all.stop_direction === UP) === rises(side, 'stop')
  return {
    trigger: { kind: isStop ? 'stop' : 'target', price: all.stop_price },
  }
}

function order(raw: RawOrder): OrderNews {
  const [[name, all]] = Object.entries(raw.order_configuration ?? { '': {} })
  const side = sideOf(raw.side)
  const state = stateOf(raw.status)
  const isMarket = name.startsWith('market_')
  return {
    id: raw.order_id,
    ownId: raw.client_order_id || null,
    marketId: raw.product_id,
    side,
    type: isMarket ? 'market' : 'limit',
    price: isMarket ? null : above0(all.limit_price),
    ...waitsFor(side, all),
    // One in money has no size in coins until it has bought some.
    size: above0(all.base_size) ?? raw.filled_size,
    filled: raw.filled_size,
    averagePrice: above0(raw.average_filled_price),
    ...(above0(raw.total_fees) ? { quoteFee: raw.total_fees } : {}),
    state,
    why:
      state === 'open' || state === 'filled'
        ? null
        : reasonOf(raw.reject_message, raw.cancel_message, raw.reject_reason),
    createdAt: Date.parse(raw.created_time),
    updatedAt: Date.parse(
      raw.last_update_time || raw.last_fill_time || raw.created_time,
    ),
  }
}

/** An order as the connection tells it, which is less than the list does. */
type ToldOrder = {
  order_id: string
  client_order_id: string
  product_id: string
  order_side: 'BUY' | 'SELL'
  order_type: string
  status: string
  limit_price: string
  cumulative_quantity: string
  leaves_quantity: string
  avg_price: string
  total_fees: string
  creation_time: string
  cancel_reason: string
  /** Written both ways in its manual. */
  reject_reason?: string
  reject_Reason?: string
}

/** What is known of its shape. Of one with a trigger that is too little. */
function shapeOf(raw: ToldOrder, state: OrderState): Partial<OrderNews> {
  const all = writeDecimal(
    plus(decimal(raw.cumulative_quantity), decimal(raw.leaves_quantity)),
  )
  switch (raw.order_type.toUpperCase().replace(/\W/g, '_')) {
    case 'LIMIT':
      return { type: 'limit', price: above0(raw.limit_price), size: all }
    case 'MARKET':
      return {
        type: 'market',
        price: null,
        // What is left of a purchase may be money. What it bought is not.
        ...(raw.order_side === 'SELL'
          ? { size: all }
          : state === 'open'
            ? {}
            : { size: raw.cumulative_quantity }),
      }
    default:
      return {}
  }
}

function told(raw: ToldOrder, ts: number): OrderNews {
  const state = stateOf(raw.status)
  return {
    id: raw.order_id,
    ownId: raw.client_order_id || undefined,
    marketId: raw.product_id,
    side: sideOf(raw.order_side),
    ...shapeOf(raw, state),
    filled: raw.cumulative_quantity,
    averagePrice: above0(raw.avg_price) ?? undefined,
    ...(above0(raw.total_fees) ? { quoteFee: raw.total_fees } : {}),
    state,
    ...(state === 'cancelled' || state === 'refused'
      ? {
          why: reasonOf(
            raw.reject_reason,
            raw.reject_Reason,
            raw.cancel_reason,
          ),
        }
      : {}),
    createdAt: Date.parse(raw.creation_time),
    updatedAt: ts,
  }
}

const ORDERS = 'orders'

function read(said: any, { notes }: Line): Array<News> {
  if (said.type === 'error') {
    return /authenti/i.test(said.message)
      ? [{ denied: said.message }]
      : [{ lost: said.message }]
  }
  const number: number = said.sequence_num
  const last = notes.get('last') as number | undefined
  notes.set('last', number)
  if (last !== undefined && number > last + 1) {
    return [{ lost: `Message ${last + 1} never came` }]
  }
  if (said.channel === 'subscriptions') {
    const { user, heartbeats } = said.events[0].subscriptions
    if (!user) return []
    return [
      'ready',
      ...(heartbeats ? [{ on: ORDERS, joined: true as const }] : []),
    ]
  }
  if (said.channel !== 'user') return []
  const ts = Date.parse(said.timestamp)
  const orders = (said.events as Array<any>).flatMap(({ type, orders: all }) =>
    ((all as Array<ToldOrder> | null | undefined) ?? [])
      .map((raw) => told(raw, ts))
      // A new connection begins with all that is open, 50 at a time, and says
      // less of them than the list, which is asked for then anyway.
      .filter(({ state }) => type !== 'snapshot' || state !== 'open'),
  )
  return ['ready', ...(orders.length > 0 ? [{ on: ORDERS, orders }] : [])]
}

export const coinbaseAccountSocket: SocketRule = {
  url: () => 'wss://advanced-trade-ws-user.coinbase.com',
  signIn: (key, at) =>
    JSON.stringify({
      type: 'subscribe',
      channel: 'user',
      jwt: tokenFor(key, at),
    }),
  // A heartbeat comes every second.
  silenceMs: 15_000,
  join: () => [JSON.stringify({ type: 'subscribe', channel: 'heartbeats' })],
  leave: () => [],
  read,
}

// Requests

const own = <T>(
  path: string,
  about: Record<string, string>,
  read_: (answer: any) => T,
): Ask<T> => {
  const query = new URLSearchParams(about).toString()
  return {
    to: `${BROKERAGE}${path}${query ? `?${query}` : ''}`,
    signed: true,
    read: read_,
  }
}

const act = <T>(
  path: string,
  about: object,
  read_: (answer: any) => T,
): Ask<T> => ({
  to: `${BROKERAGE}${path}`,
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(about),
  signed: true,
  urgent: true,
  read: read_,
})

/** A list that comes in pages, all of it. */
const pages = <T>(
  path: string,
  about: Record<string, string>,
  read_: (answers: Array<any>) => T,
): Ask<T> => ({
  ...own(path, about, read_),
  next: ({ has_next: isMore, cursor }) =>
    isMore && cursor ? own(path, { ...about, cursor }, () => {}).to : null,
})

const LIST = '/orders/historical/batch'
const PAGE = '100'
const listed = (answers: Array<{ orders: Array<RawOrder> }>) =>
  answers.flatMap(({ orders }) => orders.map(order))

function describe(out: OrderOut) {
  const { market, side, size, trigger, otherTrigger, type } = out
  const configuration = (): Record<string, Configuration> => {
    if (trigger && otherTrigger) {
      const [stop, target] =
        trigger.kind === 'stop'
          ? [trigger, otherTrigger]
          : [otherTrigger, trigger]
      return {
        trigger_bracket_gtc: {
          base_size: size,
          limit_price: target.price,
          stop_trigger_price: stop.price,
        },
      }
    }
    const limit = out.price ?? undefined
    if (trigger) {
      return {
        stop_limit_stop_limit_gtc: {
          base_size: size,
          limit_price: limit,
          stop_price: trigger.price,
          stop_direction: rises(side, trigger.kind) ? UP : DOWN,
        },
      }
    }
    return type === 'limit'
      ? {
          limit_limit_gtc: {
            base_size: size,
            limit_price: limit,
            post_only: out.postOnly,
          },
        }
      : {
          market_market_ioc: out.isMoney
            ? { quote_size: size }
            : { base_size: size },
        }
  }
  return {
    product_id: market.id,
    side: side.toUpperCase(),
    order_configuration: configuration(),
  }
}

type RawAccount = {
  currency: string
  available_balance: { value: string }
  hold: { value: string }
  type?: string
  platform?: string
}

/** A vault pays for nothing, and money for futures is somewhere else. */
const isSpendable = ({ type, platform }: RawAccount): boolean =>
  type !== 'ACCOUNT_TYPE_VAULT' && (!platform || !/CFM|INTX/.test(platform))

function balances(answers: Array<{ accounts: Array<RawAccount> }>) {
  const found = new Map<string, Balance>()
  for (const raw of answers.flatMap(({ accounts }) => accounts)) {
    if (!isSpendable(raw)) continue
    const { currency } = raw
    const there = found.get(currency)
    const add = (known: string | undefined, ...more: Array<string>): string =>
      writeDecimal(more.map(decimal).reduce(plus, decimal(known ?? '0')))
    const free = raw.available_balance.value
    found.set(currency, {
      currency,
      total: add(there?.total, free, raw.hold.value),
      available: add(there?.available, free),
    })
  }
  return [...found.values()].filter(({ total }) => Number(total) !== 0)
}

const DAY_MS = 86_400_000

export const coinbaseAccount: AccountFile = {
  keyFields: ['apiKey', 'secret'],
  keyTrouble,
  checkKey: () =>
    own('/key_permissions', {}, ({ can_view: sees, can_trade: trades }) => {
      const missing = [...(sees ? [] : ['View']), ...(trades ? [] : ['Trade'])]
      return missing.length === 0
        ? null
        : `This Coinbase key may not do all it takes. It needs ${missing.map((each) => `"${each}"`).join(' and ')}, which is chosen when a key is made`
    }),
  sign,
  needsApp: () => 'its accounts',
  ownId: (id) => id,

  takesMoney: ({ type, side, hasTrigger }) =>
    type === 'market' && side === 'buy' && !hasTrigger,
  triggersAreLimits: true,
  takesPairs: true,

  place: (out) =>
    act(
      '/orders',
      { client_order_id: out.id, ...describe(out) },
      ({ success_response: { order_id: id } }) => {
        if (!id) throw new Error('An order without a number')
        return { id }
      },
    ),
  tryOut: (out) => act('/orders/preview', describe(out), () => {}),
  cancel: (_, id) => [
    act('/orders/batch_cancel', { order_ids: [id] }, () => {}),
  ],

  order: (market, which) => {
    if ('id' in which) {
      return [
        own(`/orders/historical/${which.id}`, {}, (answer) =>
          order(answer.order),
        ),
      ]
    }
    const since = new Date(Date.now() - DAY_MS).toISOString()
    return [
      pages(
        LIST,
        { product_ids: market.id, start_date: since, limit: PAGE },
        (answers) => {
          const found = listed(answers).find(
            (each) => each.ownId === which.ownId,
          )
          if (!found && answers.some(isKeptBack)) throw new Error(KEPT_BACK)
          return found ?? null
        },
      ),
    ]
  },
  openOrders: () => ({
    asks: [
      pages(
        LIST,
        // Stops that wait are in here too.
        { order_status: 'OPEN', product_type: 'SPOT', limit: PAGE },
        listed,
      ),
    ],
    read: ([all]: [Array<OrderNews>]) => all,
  }),
  pastOrders: () => ({
    asks: [
      own(LIST, { product_type: 'SPOT', limit: PAGE }, (answer) =>
        listed([answer]).filter(({ state }) => state !== 'open'),
      ),
    ],
    read: ([all]: [Array<OrderNews>]) => all,
  }),
  watch: () => [{ name: ORDERS, ask: ORDERS, socket: 'account' }],

  balances: () => ({
    asks: [pages('/accounts', { limit: '250' }, balances)],
    read: ([all]: [Array<Balance>]) => all,
  }),
}
