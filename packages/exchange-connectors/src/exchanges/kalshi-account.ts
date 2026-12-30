// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Kalshi.
 *
 * What is not obvious about it:
 * - It knows orders for the Yes of a question only: who buys a No at 0.4 sells a
 *   Yes at 0.6. What it tells of them later does not say which of the two it
 *   was, so we write that into our own id.
 * - Its questions are kept on several machines, and an order is only found on
 *   the right one. A cancel that does not name its question goes to the first
 *   machine, and is told there that there is no such order.
 * - Orders go to one address and everything that is asked to another one. The
 *   second hears of an order a moment later, and does not say when it has.
 * - It has no orders at market, and nothing that waits for a trigger.
 * - It hands out keys of two kinds and wants another signature with each.
 * - A position is told as a number of contracts, below zero for No. An account
 *   can only have the one or the other: buying the second sells the first.
 */

import { ed25519 } from '@noble/curves/ed25519.js'

import { decimal, divide, plus, writeDecimal } from '../core/decimal'
import { base64, bytesOf, digest, hex } from '../core/hmac'
import { sumOf } from '../core/order-keeper'
import { BEFORE_ED25519, bytesAfter, readPem, rsaIn } from '../core/pem'
import {
  MAY_NOT_TRADE,
  noOf,
  otherPrice,
  plain,
  readsAt,
  writesAt,
} from './kalshi-shared'
import type {
  AccountFile,
  Ask,
  OrderNews,
  OrderOut,
  Placed,
  PositionNews,
  Questions,
  Signature,
  Where,
} from '../format'
import type { Balance, Key, Market, OrderState, Side } from '../types'

// Keys

type Signs = (text: string) => Uint8Array | Promise<Uint8Array>

const RSA = { name: 'RSA-PSS', hash: 'SHA-256' }

async function signRsa(key: Uint8Array, text: string): Promise<Uint8Array> {
  const { subtle } = crypto
  const ready = await subtle.importKey(
    'pkcs8',
    key as BufferSource,
    RSA,
    false,
    ['sign'],
  )
  const signed = await subtle.sign(
    { name: RSA.name, saltLength: 32 },
    ready,
    bytesOf(text) as BufferSource,
  )
  return new Uint8Array(signed)
}

function readSecret(secret: string): Signs | null {
  const bytes = /ENCRYPTED/.test(secret) ? null : readPem(secret)
  if (!bytes) return null
  const seed = bytesAfter(bytes, BEFORE_ED25519, 32)
  if (seed) return (text) => ed25519.sign(bytesOf(text), seed)
  const rsa = rsaIn(bytes)
  return rsa && ((text) => signRsa(rsa, text))
}

function keyTrouble({ secret }: Key): string | null {
  return readSecret(secret)
    ? null
    : 'That is no private key of Kalshi. Theirs is a text of several lines that begins with "-----BEGIN PRIVATE KEY-----" or "-----BEGIN RSA PRIVATE KEY-----"'
}

async function sign(
  ask: Ask<unknown>,
  { apiKey, secret }: Key,
  at: number,
  where: Where,
): Promise<Signature> {
  const signs = readSecret(secret)
  if (!signs) throw new Error('That is no private key of Kalshi')
  const { method = 'GET', body, headers } = ask
  const to = (method === 'GET' ? readsAt : writesAt)(where) + ask.to
  const said = await signs(`${at}${method}${new URL(to).pathname}`)
  return {
    to,
    body,
    headers: {
      ...headers,
      'KALSHI-ACCESS-KEY': apiKey,
      'KALSHI-ACCESS-TIMESTAMP': String(at),
      'KALSHI-ACCESS-SIGNATURE': base64(said),
    },
  }
}

// Orders

type Answer = 'yes' | 'no'

type RawOrder = {
  order_id: string
  client_order_id: string
  ticker: string
  /** How an order was told before, and as long as it is it says more. */
  side?: Answer
  action?: Side
  /** 'bid' for whoever buys a Yes or sells a No. */
  book_side: 'bid' | 'ask'
  type: 'limit' | 'market'
  status: string
  yes_price_dollars: string
  no_price_dollars: string
  fill_count_fp: string
  initial_count_fp: string
  taker_fees_dollars: string
  maker_fees_dollars: string
  created_time?: string | null
  last_update_time?: string | null
}

type RawFill = {
  fill_id: string
  order_id: string
  count_fp: string
  yes_price_dollars: string
  no_price_dollars: string
}

/** The end of an id of ours says which of the two answers it was about. */
const MARK = /:(yes|no)$/
const answerOf = (market: Market): Answer =>
  market.own?.side === 'no' ? 'no' : 'yes'
const tickerOf = (market: Market): string => String(market.own?.ticker)
const marked = (id: string, market: Market): string =>
  `${id}:${answerOf(market)}`

const buysYes = (side: Side, answer: Answer): boolean =>
  (side === 'buy') === (answer === 'yes')

/** Which answer an order is about, and whether it buys or sells it. */
function meant(raw: RawOrder): { answer: Answer; side: Side } {
  const [, ours] = MARK.exec(raw.client_order_id) ?? []
  if (!ours && raw.side && raw.action) {
    return { answer: raw.side, side: raw.action }
  }
  const isBid = raw.book_side === 'bid'
  // Of somebody else's order that is all there is to go by.
  const answer = (ours as Answer | undefined) ?? (isBid ? 'yes' : 'no')
  return {
    answer,
    side: buysYes('buy', answer) === isBid ? 'buy' : 'sell',
  }
}

const STATES: Record<string, OrderState> = {
  executed: 'filled',
  canceled: 'cancelled',
}

const USD = 'USD'

function order(raw: RawOrder, fills: Array<RawFill>): OrderNews {
  const { answer, side } = meant(raw)
  const price = answer === 'yes' ? 'yes_price_dollars' : 'no_price_dollars'
  const sum = sumOf(
    fills
      .filter(({ order_id: id }) => id === raw.order_id)
      .map((fill) => ({
        id: fill.fill_id,
        orderId: fill.order_id,
        ownId: null,
        marketId: raw.ticker,
        side,
        price: fill[price],
        size: fill.count_fp,
        fee: null,
        ts: 0,
      })),
  )
  const createdAt = Date.parse(raw.created_time ?? '') || 0
  const filled = plain(raw.fill_count_fp)
  return {
    id: raw.order_id,
    ownId: raw.client_order_id.replace(MARK, '') || null,
    marketId: answer === 'yes' ? raw.ticker : noOf(raw.ticker),
    side,
    type: raw.type,
    price: raw.type === 'market' ? null : plain(raw[price]),
    size: plain(raw.initial_count_fp),
    filled,
    ...(sum ? { averagePrice: sum.averagePrice } : {}),
    ...(filled === '0' ? {} : { fee: feeOf(raw) }),
    state: STATES[raw.status] ?? 'open',
    createdAt,
    updatedAt: Date.parse(raw.last_update_time ?? '') || createdAt,
  }
}

const feeOf = (raw: RawOrder): OrderNews['fee'] => ({
  amount: writeDecimal(
    plus(decimal(raw.taker_fees_dollars), decimal(raw.maker_fees_dollars)),
  ),
  currency: USD,
})

/** Its Yes at the price that comes to the same. */
const describe = (out: OrderOut) => {
  const answer = answerOf(out.market)
  const price = out.price ?? ''
  return {
    ticker: tickerOf(out.market),
    client_order_id: marked(out.id, out.market),
    side: buysYes(out.side, answer) ? 'bid' : 'ask',
    count: out.size,
    price: answer === 'yes' ? price : otherPrice(price),
    time_in_force: 'good_till_canceled',
    self_trade_prevention_type: 'taker_at_cross',
    ...(out.postOnly ? { post_only: true } : {}),
  }
}

type RawPlaced = {
  order_id: string
  fill_count: string
  average_fill_price?: string
}

const placed = (raw: RawPlaced, answer: Answer): Placed => {
  if (!raw.order_id) throw new Error('An order without a number')
  const price = raw.average_fill_price
  return {
    id: raw.order_id,
    filled: plain(raw.fill_count),
    ...(price
      ? { averagePrice: answer === 'yes' ? plain(price) : otherPrice(price) }
      : {}),
  }
}

// Requests

const own = <T>(
  path: string,
  about: Record<string, string>,
  read: (answer: any) => T,
): Ask<T> => {
  const query = new URLSearchParams(about).toString()
  return {
    to: query ? `${path}?${query}` : path,
    weight: 10,
    signed: true,
    read,
  }
}

/** A list that comes in pages, all of it. */
const pages = <T>(
  path: string,
  about: Record<string, string>,
  read: (answers: Array<any>) => T,
): Ask<T> => ({
  ...own(path, about, read),
  next: ({ cursor }) =>
    cursor ? own(path, { ...about, cursor }, () => {}).to : null,
})

const orders = (about: Record<string, string>): Ask<Array<RawOrder>> =>
  own('/portfolio/orders', about, (answer) => answer.orders)
const fills = (about: Record<string, string>): Ask<Array<RawFill>> =>
  own('/portfolio/fills', about, (answer) => answer.fills)

const hasFilled = (raw: RawOrder): boolean => Number(raw.fill_count_fp) > 0

/**
 * Orders, and what they filled at where they did. An order tells what it cost
 * without saying which of the two answers that is counted in.
 */
const withFills = <T>(
  ask: Ask<Array<RawOrder>>,
  pick: (all: Array<OrderNews>) => T,
  about: (raw: Array<RawOrder>) => Record<string, string>,
): Questions<T> => ({
  asks: [ask],
  more: ([all]: [Array<RawOrder>]) => {
    const some = all.filter(hasFilled)
    return some.length > 0 ? [fills(about(some))] : []
  },
  read: ([all, traded = []]: [Array<RawOrder>, Array<RawFill>?]) =>
    pick(all.map((raw) => order(raw, traded))),
})

type RawPosition = {
  ticker: string
  position_fp: string
  market_exposure_dollars: string
}

function position(raw: RawPosition): PositionNews {
  const count = decimal(raw.position_fp)
  const isNo = count.digits < 0n
  const size = { ...count, digits: isNo ? -count.digits : count.digits }
  const cost = decimal(raw.market_exposure_dollars)
  return {
    marketId: isNo ? noOf(raw.ticker) : raw.ticker,
    side: 'long',
    size: Number(writeDecimal(size)),
    entry: Number(writeDecimal(divide(cost, size, 6))),
    mark: null,
    liquidation: null,
    leverage: null,
    isolated: true,
    profit: null,
    worth: null,
    margin: Number(writeDecimal(cost)),
    maintenance: null,
  }
}

/** Letters, digits and a few signs, and 64 of them with our mark. */
const OWN_ID = /^[\w:+=/-]{1,60}$/

const MAY_TRADE = ['write', 'write::trade']

export const kalshiAccount: AccountFile = {
  keyFields: ['apiKey', 'secret'],
  keyTrouble,
  checkKey: ({ apiKey }) => ({
    asks: [
      // Whoever may not see this has a wrong key, or one for something else.
      orders({ status: 'resting', limit: '1' }),
      {
        ...own('/api_keys', {}, (answer) => answer.api_keys),
        // Not every key may see this list, and that is no reason.
        orElse: () => ({ answer: [] }),
      },
    ],
    read: ([, all]: [
      unknown,
      Array<{ api_key_id: string; scopes: Array<string> }>,
    ]) => {
      const ours = all.find(({ api_key_id: id }) => id === apiKey)
      return !ours || ours.scopes.some((each) => MAY_TRADE.includes(each))
        ? null
        : MAY_NOT_TRADE
    },
  }),
  sign,
  ownId: (id) => (OWN_ID.test(id) ? id : hex(digest(id)).slice(0, 32)),

  onlyLimits: true,
  noTriggers: true,
  tellsLate: true,

  place: (out) => ({
    to: '/portfolio/events/orders',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(describe(out)),
    weight: 10,
    signed: true,
    urgent: true,
    read: (answer: RawPlaced) => placed(answer, answerOf(out.market)),
  }),
  cancel: (market, id) => [
    {
      to: `/portfolio/events/orders/${encodeURIComponent(id)}?${new URLSearchParams({ market_ticker: tickerOf(market) })}`,
      method: 'DELETE',
      weight: 2,
      signed: true,
      urgent: true,
      read: () => {},
    },
  ],

  order: (market, which) => {
    if ('id' in which) {
      const { id } = which
      return [
        withFills(
          own(
            `/portfolio/orders/${encodeURIComponent(id)}`,
            {},
            (answer: { order: RawOrder }) => [answer.order],
          ),
          ([found]) => found,
          () => ({ order_id: id }),
        ),
      ]
    }
    const id = marked(which.ownId, market)
    return [
      withFills(
        own(
          '/portfolio/orders',
          { ticker: tickerOf(market), limit: '200' },
          (answer: { orders: Array<RawOrder> }) =>
            answer.orders.filter((raw) => raw.client_order_id === id),
        ),
        ([found]) => found ?? null,
        ([raw]) => ({ order_id: raw.order_id }),
      ),
    ]
  },
  openOrders: () =>
    withFills(
      pages('/portfolio/orders', { status: 'resting', limit: '1000' }, (all) =>
        all.flatMap((answer: { orders: Array<RawOrder> }) => answer.orders),
      ),
      (all) => all,
      () => ({ limit: '1000' }),
    ),
  pastOrders: () => ({
    asks: [
      orders({ status: 'executed', limit: '100' }),
      orders({ status: 'canceled', limit: '100' }),
      fills({ limit: '1000' }),
    ],
    read: ([filled, cancelled, traded]: [
      Array<RawOrder>,
      Array<RawOrder>,
      Array<RawFill>,
    ]) => [...filled, ...cancelled].map((raw) => order(raw, traded)),
  }),
  watch: () => [],
  asksEveryMs: 5_000,

  balances: () => ({
    asks: [
      own('/portfolio/balance', {}, ({ balance_dollars: money }) => [
        { currency: USD, total: plain(money), available: plain(money) },
      ]),
    ],
    read: ([all]: [Array<Balance>]) => all,
  }),
  positions: () =>
    pages(
      '/portfolio/positions',
      { count_filter: 'position', limit: '1000' },
      (all) =>
        all
          .flatMap(
            (answer: { market_positions: Array<RawPosition> }) =>
              answer.market_positions,
          )
          .filter(({ position_fp: count }) => Number(count) !== 0)
          .map(position),
    ),
}
