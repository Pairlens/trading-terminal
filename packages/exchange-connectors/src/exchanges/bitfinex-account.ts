// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Bitfinex, for coins.
 *
 * What is not obvious about it:
 * - An account has three wallets. Coins are bought and sold out of the one it
 *   calls `exchange`, and an order says so in its type: `EXCHANGE LIMIT`. One
 *   without that word borrows money, and nothing here sends or shows those.
 * - An amount below zero sells.
 * - It has stops and nothing that takes a profit. So a target goes as a limit
 *   order that waits in the book at that price, which does the same.
 * - Our id for an order has to be a whole number, and it may come back another
 *   day.
 * - A stop keeps its number when it goes off. Its type becomes another one.
 * - It keeps orders that are over for two weeks.
 * - A trade is told first without what it cost, and again a moment later with it.
 * - A paper account is one to itself with keys of its own. Its money has `TEST`
 *   in front of its name.
 * - An order has room for the code of whoever brought the customer
 *   (`meta.aff_code`), and nothing here fills it in.
 */

import { decimal, minus, multiply, plus, writeDecimal } from '../core/decimal'
import { digest, hex, hmacSha384 } from '../core/hmac'
import { ACCOUNT, coinOf, sideOf, sizeOf } from './bitfinex-shared'
import type {
  AccountFile,
  Ask,
  Fill,
  News,
  OrderNews,
  OrderOut,
  Placed,
  SocketRule,
} from '../format'
import type { Balance, Key, OrderState } from '../types'

type RawOrder = [
  id: number,
  group: number | null,
  ownId: number | null,
  symbol: string,
  createdAt: number,
  updatedAt: number,
  left: number,
  size: number,
  type: string,
  typeBefore: string | null,
  endsAt: number | null,
  _: unknown,
  flags: number,
  status: string,
  _: unknown,
  _: unknown,
  /** Of a stop it is what it waits for. */
  price: number,
  averagePrice: number,
  trailing: number,
  /** Of a stop that becomes a limit order. */
  limit: number,
]
type RawTrade = [
  id: number,
  symbol: string,
  ts: number,
  orderId: number,
  amount: number,
  price: number,
  type: string,
  orderPrice: number,
  maker: number,
  /** Below zero is what somebody paid. Not there the first time. */
  fee: number | null,
  feeCurrency: string | null,
]
type RawMoney = [
  wallet: string,
  currency: string,
  total: number,
  interest: number,
  /** Not there while it is still working that out. */
  available: number | null,
]

// Reading

/** What every order for coins begins with. */
const OF_COINS = 'EXCHANGE '

const plain = (value: number): string => writeDecimal(decimal(value))

const WHY: Array<[words: RegExp, why: string]> = [
  [/^INSUFFICIENT/, 'There is not enough in the account for this order'],
  [/^POSTONLY/, 'It would have been filled at once, and it was only to wait'],
  [/^FILLORKILL/, 'It could not be filled at once and whole'],
  [/^IOC/, 'Nothing was there to fill it at once'],
  [/^RSN_BOOK_SLIP/, 'It would have moved the price too far'],
  [/^RSN_PAUSE/, 'The market was paused'],
]

/** Its words for an order that is over, such as `CANCELED was: PARTIALLY…`. */
function endOf(
  status: string,
  hasTraded: boolean,
): { state: OrderState; why: string | null } {
  if (status.startsWith('EXECUTED')) return { state: 'filled', why: null }
  if (/^(CANCELED|ACTIVE|PARTIALLY FILLED)/.test(status)) {
    return { state: 'cancelled', why: null }
  }
  return {
    state: hasTraded ? 'cancelled' : 'refused',
    why: WHY.find(([words]) => words.test(status))?.[1] ?? status,
  }
}

function order(raw: RawOrder, isOver: boolean): OrderNews {
  const [id, , ownId, marketId, createdAt, updatedAt, left, size] = raw
  const type = raw[8].slice(OF_COINS.length)
  const [status, price, average, limit] = [raw[13], raw[16], raw[17], raw[19]]
  const isStop = type === 'STOP' || type === 'STOP LIMIT'
  const isLimit = !/^(MARKET|STOP|TRAILING STOP)$/.test(type)
  const filled = minus(decimal(sizeOf(size)), decimal(sizeOf(left)))
  const hasTraded = filled.digits > 0n
  return {
    id: String(id),
    ownId: ownId ? String(ownId) : null,
    marketId,
    side: sideOf(size),
    type: isLimit ? 'limit' : 'market',
    price: isLimit ? plain(isStop ? limit : price) : null,
    ...(isStop ? { trigger: { kind: 'stop', price: plain(price) } } : {}),
    size: sizeOf(size),
    filled: writeDecimal(filled),
    averagePrice: hasTraded && average > 0 ? plain(average) : null,
    ...(isOver ? endOf(status, hasTraded) : { state: 'open' }),
    createdAt,
    updatedAt,
  }
}

const orders =
  (isOver: boolean) =>
  (all: Array<RawOrder>): Array<OrderNews> =>
    all
      .filter(({ 8: type }) => type.startsWith(OF_COINS))
      .map((raw) => order(raw, isOver))

const fill = (raw: RawTrade): Fill => {
  const [id, marketId, ts, orderId, amount, price] = raw
  const [fee, currency] = [raw[9], raw[10]]
  return {
    id: String(id),
    orderId: String(orderId),
    ownId: null,
    marketId,
    side: sideOf(amount),
    price: plain(price),
    size: sizeOf(amount),
    fee:
      fee === null || !currency
        ? null
        : { amount: plain(fee === 0 ? 0 : -fee), currency: coinOf(currency) },
    ts,
  }
}

/** What is set aside for orders that wait, by its own names for the money. */
function setAside(waiting: Array<RawOrder>): Map<string, string> {
  const held = new Map<string, string>()
  for (const raw of orders(false)(waiting)) {
    const { marketId, side, size = '0', filled = '0' } = raw
    const pair = marketId.slice(1)
    const [base, quote] = pair.includes(':')
      ? pair.split(':')
      : [pair.slice(0, 3), pair.slice(3)]
    const price = raw.price ?? raw.trigger?.price ?? '0'
    const left = minus(decimal(size), decimal(filled))
    const [money, amount] =
      side === 'sell' ? [base, left] : [quote, multiply(left, decimal(price))]
    const before = decimal(held.get(money) ?? '0')
    held.set(money, writeDecimal(plus(before, amount)))
  }
  return held
}

const balances = ([all, waiting = []]: [
  Array<RawMoney>,
  Array<RawOrder>?,
]): Array<Balance> => {
  const held = setAside(waiting)
  return all
    .filter(([wallet, , total]) => wallet === 'exchange' && total > 0)
    .map(([, currency, total, , available]) => {
      const free = minus(decimal(total), decimal(held.get(currency) ?? '0'))
      return {
        currency: coinOf(currency),
        total: plain(total),
        available:
          available === null
            ? writeDecimal(free.digits > 0n ? free : decimal(0))
            : plain(Math.max(0, available)),
      }
    })
}

// Signing

/** Its numbers have to grow, over all devices that use the key. */
const nonceOf = (at: number): string => String(at * 1_000)

const seal = (key: Key, said: string): string =>
  hex(hmacSha384(key.secret, said))

/** One question about the account. The signature is added when it leaves. */
const own = <T>(
  what: string,
  about: Record<string, unknown>,
  read: (answer: any) => T,
): Ask<T> => ({
  to: `${ACCOUNT}/auth/${what}`,
  method: 'POST',
  body: JSON.stringify(about),
  signed: true,
  read,
})

const sign: AccountFile['sign'] = ({ to, body = '' }, key, at) => {
  const nonce = nonceOf(at)
  const path = to.slice(to.indexOf('/v2/'))
  return {
    to,
    headers: {
      'Content-Type': 'application/json',
      'bfx-nonce': nonce,
      'bfx-apikey': key.apiKey,
      'bfx-signature': seal(key, `/api${path}${nonce}${body}`),
    },
    body,
  }
}

// Its socket

const TOPIC = 'account'
/** What we write on a ping, to know which one it answers. */
const ALIVE = 1
const JOINED = 2

const ping = (cid: number): string => JSON.stringify({ event: 'ping', cid })

const OVERTAKEN = 10114

type Said = {
  event: string
  status?: string
  code?: number
  msg?: string
  cid?: number
}
type Told = [channel: number, what: string, about: any]

function event({
  event: name,
  status,
  code,
  msg = '',
  cid,
}: Said): Array<News> {
  switch (name) {
    case 'auth':
      if (status === 'OK') return ['ready']
      // Another request with a higher number got there first.
      if (code === OVERTAKEN) return [{ lost: msg }]
      return [{ denied: `${msg} (${code})` }]
    case 'pong':
      return cid === JOINED ? [{ on: TOPIC, joined: true }] : ['pong']
    case 'info':
      return code === 20051 || code === 20061
        ? [{ lost: `${msg} (${code})` }]
        : []
    default:
      return []
  }
}

function told([, what, about]: Told): Array<News> {
  switch (what) {
    case 'on':
    case 'ou':
    case 'oc': {
      const news = orders(what === 'oc')([about])
      return news.length > 0 ? [{ on: TOPIC, orders: news }] : []
    }
    case 'te':
    case 'tu':
      return (about as RawTrade)[6]?.startsWith(OF_COINS)
        ? [{ on: TOPIC, fills: [fill(about)] }]
        : []
    default:
      return []
  }
}

export const bitfinexAccountSocket: SocketRule = {
  url: () => 'wss://api.bitfinex.com/ws/2',
  ping: { everyMs: 20_000, frame: () => ping(ALIVE) },
  signIn: (key, at) => {
    const authNonce = nonceOf(at)
    const authPayload = `AUTH${authNonce}`
    return JSON.stringify({
      event: 'auth',
      apiKey: key.apiKey,
      authNonce,
      authPayload,
      authSig: seal(key, authPayload),
      filter: ['trading'],
    })
  },
  // Being let in is listening already. The answer to this says that it works.
  join: () => [ping(JOINED)],
  leave: () => [],
  read: (frame: Said | Told) =>
    Array.isArray(frame) ? told(frame) : event(frame),
}

// Orders

const POST_ONLY = 4_096

/** The higher or the lower one of two prices. */
const further = (a: string, b: string, isSale: boolean): string =>
  minus(decimal(a), decimal(b)).digits > 0n === isSale ? a : b

/** How it spells what kind of order this is, and at what price. */
function kindOf({ type, side, price, trigger }: OrderOut) {
  if (trigger?.kind === 'stop') {
    return type === 'limit' && price !== null
      ? { type: 'STOP LIMIT', price: trigger.price, price_aux_limit: price }
      : { type: 'STOP', price: trigger.price }
  }
  if (trigger) {
    // One with a limit fills once the market has come to both of the prices.
    return {
      type: 'LIMIT',
      price:
        type === 'limit' && price !== null
          ? further(trigger.price, price, side === 'sell')
          : trigger.price,
    }
  }
  return type === 'limit' && price !== null
    ? { type: 'LIMIT', price }
    : { type: 'MARKET' }
}

function placed([, , , , [first]]: Array<any>): Placed {
  const [id] = first as RawOrder
  if (!id) throw new Error('An order without a number')
  return { id: String(id) }
}

/** The biggest number it takes from us has 45 bits. */
const OWN_ID_BITS = 45n

const PAST = 'r/orders/hist'
/** An order that is looked up by our own id was sent a moment ago. */
const LATELY_MS = 86_400_000

const RIGHTS: Record<string, string> = {
  orders: 'Create and cancel orders',
  wallets: 'Get wallet balances and addresses',
  history: 'Get historical balances and trade information',
}

type Right = [scope: string, mayRead: number, mayWrite: number]

/** `PPT` is what it calls its paper accounts. */
const IS_PAPER = 21

/** What is wrong with a key for this kind of trading, as a sentence. */
const checkKey =
  (isPaper: boolean): NonNullable<AccountFile['checkKey']> =>
  () => ({
    asks: [own('r/permissions', {}, (rights: Array<Right>) => rights)],
    more: ([rights]: [Array<Right>]) =>
      rights.some(([scope, mayRead]) => scope === 'account' && mayRead)
        ? [own('r/info/user', {}, (user) => user[IS_PAPER] === 1)]
        : [],
    read: ([rights, isOfPaper = isPaper]: [Array<Right>, boolean?]) => {
      if (isOfPaper !== isPaper) {
        return isPaper
          ? 'This key is from a real Bitfinex account. Practising takes a key made in a paper trading sub-account'
          : 'This key is from a paper trading sub-account of Bitfinex. It cannot trade real money'
      }
      const can = new Map(rights.map(([scope, ...may]) => [scope, may]))
      const missing = Object.keys(RIGHTS).filter(
        (scope) => !can.get(scope)?.[scope === 'orders' ? 1 : 0],
      )
      return missing.length === 0
        ? null
        : `This Bitfinex key may not do all it takes. Switch on ${missing.map((each) => `"${RIGHTS[each]}"`).join(' and ')} for it, on Bitfinex's page with your API keys`
    },
  })

export const bitfinexAccount: AccountFile = {
  keyFields: ['apiKey', 'secret'],
  checkKey: checkKey(false),
  sign,
  inTurn: true,

  ownId: (id) => {
    const start = BigInt(`0x${hex(digest(id)).slice(0, 16)}`)
    // One that is 0 would be none.
    return String((start % (2n ** OWN_ID_BITS - 1n)) + 1n)
  },

  place: (out) => {
    const { type, ...prices } = kindOf(out)
    return own(
      'w/order/submit',
      {
        type: `${OF_COINS}${type}`,
        symbol: out.market.id,
        amount: `${out.side === 'sell' ? '-' : ''}${out.size}`,
        ...prices,
        cid: Number(out.id),
        ...(out.postOnly ? { flags: POST_ONLY } : {}),
      },
      placed,
    )
  },
  cancel: (_, id) => [own('w/order/cancel', { id: Number(id) }, () => {})],
  order: (_, which) => {
    const find =
      (isOver: boolean) =>
      (all: Array<RawOrder>): OrderNews | null =>
        orders(isOver)(all).find((each) =>
          'id' in which ? each.id === which.id : each.ownId === which.ownId,
        ) ?? null
    const about = 'id' in which ? { id: [Number(which.id)] } : {}
    return [
      own('r/orders', about, find(false)),
      own(
        PAST,
        {
          ...about,
          ...('id' in which ? {} : { start: Date.now() - LATELY_MS }),
          limit: 500,
        },
        find(true),
      ),
    ]
  },
  forgets: 'later',
  openOrders: () => ({
    asks: [own('r/orders', {}, orders(false))],
    read: ([all]: [Array<OrderNews>]) => all,
  }),
  pastOrders: () => ({
    asks: [own(PAST, { limit: 250 }, orders(true))],
    read: ([all]: [Array<OrderNews>]) => all,
  }),
  watch: () => [{ name: TOPIC, ask: null, socket: 'account' }],

  balances: () => ({
    asks: [own('r/wallets', {}, (all) => all)],
    more: ([all]: [Array<RawMoney>]) =>
      all.some(({ 4: available }) => available === null)
        ? [own('r/orders', {}, (waiting) => waiting)]
        : [],
    read: balances,
  }),
}

/** The same on a paper account, which has keys of its own. */
export const bitfinexPaperAccount: AccountFile = {
  ...bitfinexAccount,
  checkKey: checkKey(true),
}
