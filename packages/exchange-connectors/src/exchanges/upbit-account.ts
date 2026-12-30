// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders for coins at Upbit.
 *
 * What is not obvious about it:
 * - What happens to an account is only told to a program that puts its key in the
 *   header of the connection. No web page can do that, so the core asks.
 * - A market order buys for so much money and sells so many coins. One that buys
 *   so many coins goes as a limit order that takes what is there.
 * - One that buys for so much money mostly ends as cancelled: a crumb of the
 *   money is left over.
 * - No list says what an order filled at. Only the order itself does, with all of
 *   its trades.
 * - Fees are paid in what the pair is priced in.
 * - It takes no stop and no target from a program.
 * - It has nowhere to practise. It looks an order over when asked, which is what
 *   an order on paper is here.
 */

import { compare, decimal, divide, plus, writeDecimal } from '../core/decimal'
import { bytesOf, digest, digest512, hex, hmacSha512 } from '../core/hmac'
import { MAY_NOT, coinOf, isAbout, isAboutKey, momentOf } from './upbit-shared'
import type {
  AccountFile,
  Ask,
  Asks,
  OrderNews,
  OrderOut,
  OrderShape,
  Placed,
  Signature,
} from '../format'
import type { Key, OrderState } from '../types'

type UpbitTrade = { volume: string; funds: string; created_at: string }

type UpbitOrder = {
  uuid: string
  market: string
  side: 'bid' | 'ask'
  /** 'price' buys for so much money and 'market' sells so many coins. */
  ord_type: 'limit' | 'price' | 'market' | 'best'
  time_in_force?: string | null
  /** Of one for money it is how much of it. */
  price?: string | null
  volume?: string | null
  executed_volume: string
  paid_fee: string
  trades_count: number
  state: string
  identifier?: string | null
  created_at: string
  /** Only where one order was asked for. */
  trades?: Array<UpbitTrade>
}

type UpbitMoney = { currency: string; balance: string; locked: string }

// Signatures

const forUrl = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

/** Another one each time. A page on a plain address has no `randomUUID`. */
function nonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  return hex(bytes).replace(
    /^(.{8})(.{4})(.{4})(.{4})(.{12})$/,
    '$1-$2-$3-$4-$5',
  )
}

/** The way an address would say it, also what is sent as JSON. */
const asQuery = (body: string): string =>
  Object.entries(JSON.parse(body))
    .map(([name, value]) => `${name}=${value}`)
    .join('&')

function sign({ to, headers, body }: Ask<unknown>, key: Key): Signature {
  const said = body ? asQuery(body) : decodeURIComponent(to.split('?')[1] ?? '')
  const token = [
    { alg: 'HS512', typ: 'JWT' },
    {
      access_key: key.apiKey,
      nonce: nonce(),
      ...(said
        ? { query_hash: hex(digest512(said)), query_hash_alg: 'SHA512' }
        : {}),
    },
  ]
    .map((part) => forUrl(bytesOf(JSON.stringify(part))))
    .join('.')
  const seal = forUrl(hmacSha512(bytesOf(key.secret), bytesOf(token)))
  return {
    to,
    body,
    headers: {
      ...headers,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${token}.${seal}`,
    },
  }
}

const own = <T>(to: string, read: (answer: any) => T): Ask<T> => ({
  to: `/v1${to}`,
  read,
  signed: true,
})

const send = <T>(
  to: string,
  about: Record<string, string | undefined>,
  read: (answer: any) => T,
): Ask<T> => ({
  ...own(to, read),
  method: 'POST',
  body: JSON.stringify(about),
  urgent: true,
})

// Reading

/** Zeros at the end mean nothing: 2.0 is 2. */
const plain = (text: string): string => writeDecimal(decimal(text))
const sum = (all: Array<string>): string =>
  writeDecimal(all.map(decimal).reduce(plus, decimal(0)))
const isAbove0 = (text: string): boolean =>
  compare(decimal(text), decimal(0)) > 0

/** How many places the price of an order that filled in parts gets. */
const PLACES = 12

const STATES: Record<string, OrderState> = {
  done: 'filled',
  cancel: 'cancelled',
}

/** Its size is known once it is over, and what is left of the money is nothing. */
function forMoney(
  state: OrderState,
  filled: string,
): Pick<OrderNews, 'size' | 'state'> {
  if (state === 'open') return { size: undefined, state }
  return { size: filled, state: isAbove0(filled) ? 'filled' : state }
}

function order(raw: UpbitOrder): OrderNews {
  const { ord_type: kind, trades = [], price, volume } = raw
  // Our own market orders go as these too.
  const isMarket = kind !== 'limit' || raw.time_in_force === 'ioc'
  const isMoney = kind !== 'limit' && raw.side === 'bid'
  const filled = plain(raw.executed_volume)
  const traded = sum(trades.map((each) => each.volume))
  const state = STATES[raw.state] ?? 'open'
  const createdAt = momentOf(raw.created_at)
  return {
    id: raw.uuid,
    marketId: raw.market,
    ownId: raw.identifier ?? undefined,
    side: raw.side === 'bid' ? 'buy' : 'sell',
    type: isMarket ? 'market' : 'limit',
    price: isMarket || !price ? null : plain(price),
    filled,
    ...(isMoney
      ? forMoney(state, filled)
      : { size: plain(volume ?? '0'), state }),
    averagePrice: isAbove0(traded)
      ? writeDecimal(
          divide(
            decimal(sum(trades.map(({ funds }) => funds))),
            decimal(traded),
            PLACES,
          ),
        )
      : undefined,
    quoteFee: plain(raw.paid_fee),
    createdAt,
    updatedAt: Math.max(
      createdAt,
      ...trades.map((each) => momentOf(each.created_at)),
    ),
  }
}

// Orders

const ORDER = '/order'

const one = (which: string): Ask<OrderNews | null> => ({
  ...own(`${ORDER}?${which}`, order),
  orElse: (said) => (isAbout(said, '404') ? { answer: null } : null),
})

/** So many of a list are asked for one by one, for what they filled at. */
const LOOKED_AT = 30

/** A list, and what each order in it that has traded filled at. */
const withTrades = (list: Ask<Array<UpbitOrder>>): Asks<Array<OrderNews>> => ({
  asks: [list],
  more: ([all]: [Array<UpbitOrder>]) =>
    all
      .filter((each) => each.trades_count > 0)
      .slice(0, LOOKED_AT)
      .map(({ uuid }) => one(`uuid=${uuid}`)),
  read: ([all, ...traded]: [Array<UpbitOrder>, ...Array<OrderNews | null>]) => {
    const found = new Map(
      traded.flatMap((each) => each ?? []).map((each) => [each.id, each]),
    )
    return all.map((each) => found.get(each.uuid) ?? order(each))
  },
})

const PAGE = 100
const openOrders = (page: number): string =>
  `/v1/orders/open?states[]=wait&states[]=watch&limit=${PAGE}&page=${page}`

/** It has no market order for this one, so a limit that fills at once does it. */
const isMadeUp = ({
  side,
  type,
  isMoney,
}: Pick<OrderShape, 'side' | 'type' | 'isMoney'>): boolean =>
  type === 'market' && side === 'buy' && !isMoney

const kindOf = (out: OrderOut): Record<string, string> => {
  if (isMadeUp(out)) return { ord_type: 'limit', time_in_force: 'ioc' }
  if (out.type === 'limit') {
    return {
      ord_type: 'limit',
      ...(out.postOnly ? { time_in_force: 'post_only' } : {}),
    }
  }
  return { ord_type: out.isMoney ? 'price' : 'market' }
}

const describe = (out: OrderOut): Record<string, string | undefined> => ({
  market: out.market.id,
  side: out.side === 'buy' ? 'bid' : 'ask',
  ...(out.isMoney
    ? { price: out.size }
    : { volume: out.size, price: out.price ?? undefined }),
  ...kindOf(out),
})

const TRY = '/orders/test'
/** As far as anybody would want. */
const FAR = 0.05

const NO_ORDERS =
  'This key may not place orders. That is something to tick when a key is made at Upbit, next to the internet address it is for'

export const upbitAccount: AccountFile = {
  keyFields: ['apiKey', 'secret'],
  sign,
  // Nothing says what a key may do. So it is handed an order to look over: any
  // other no is about the order.
  checkKey: () => ({
    ...send(
      TRY,
      {
        market: 'USDT-BTC',
        side: 'bid',
        volume: '0.001',
        price: '1000',
        ord_type: 'limit',
      },
      (): string | null => null,
    ),
    orElse: (said) => {
      if (isAbout(said, MAY_NOT)) return { answer: NO_ORDERS }
      return isAboutKey(said) ? null : { answer: null }
    },
  }),

  ownId: (id) => (/^[\w-]{1,36}$/.test(id) ? id : hex(digest(id).slice(0, 16))),
  noTriggers: true,
  worstPrice: { market: FAR, trigger: FAR, for: isMadeUp },
  takesMoney: ({ side, type }) => type === 'market' && side === 'buy',

  place: (out) =>
    send(
      '/orders',
      { ...describe(out), identifier: out.id },
      ({ uuid }: UpbitOrder): Placed => ({ id: uuid }),
    ),
  tryOut: (out) => send(TRY, describe(out), () => {}),
  cancel: (_, id) => [
    { ...own(`${ORDER}?uuid=${id}`, () => {}), method: 'DELETE', urgent: true },
  ],
  order: (_, which) => [
    one('id' in which ? `uuid=${which.id}` : `identifier=${which.ownId}`),
  ],
  openOrders: () =>
    withTrades({
      ...own('', (pages: Array<Array<UpbitOrder>>) => pages.flat()),
      to: openOrders(1),
      next: (all: Array<UpbitOrder>, from) =>
        all.length < PAGE
          ? null
          : openOrders(Number(from.split('page=')[1]) + 1),
    }),
  pastOrders: () =>
    withTrades(own(`/orders/closed?limit=${LOOKED_AT}`, (all) => all)),

  watch: () => [],
  asksEveryMs: 3_000,

  balances: () => ({
    asks: [own('/accounts', (all) => all)],
    read: ([all]: [Array<UpbitMoney>]) =>
      all
        .map(({ currency, balance, locked }) => ({
          currency: coinOf(currency),
          total: sum([balance, locked]),
          available: plain(balance),
        }))
        .filter(({ total }) => isAbove0(total)),
  }),
}
