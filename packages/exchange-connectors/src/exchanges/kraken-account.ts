// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Kraken, for coins. Orders go by request, because only
 * the connection for futures takes them so far.
 *
 * What is not obvious about it:
 * - It has no test network. An order can be sent to be looked over instead,
 *   and that is all a paper account does.
 * - A price is the trigger of an order that has one, and its limit then goes
 *   into a second field.
 * - Its answers name a pair in its oldest way, XBTUSD, and say what an order
 *   cost without a currency. That is the second one of the pair.
 * - Its balances have two old names: XXBT for bitcoin and ZUSD for dollars.
 *   What ends in .F earns something and can be spent like the rest.
 * - A stop that comes with an order ends in February 2027. What replaces it are
 *   groups of orders, which are not built here.
 */

import { compare, decimal, minus, plus, writeDecimal } from '../core/decimal'
import {
  COMMON,
  EXECUTIONS,
  accountSocket,
  isLimit,
  kindOf,
  mayDo,
  own,
  reasonOf,
} from './kraken-private'
import { coinOf, plain } from './kraken-shared'
import type {
  AccountFile,
  Ask,
  OrderNews,
  OrderOut,
  SocketRule,
} from '../format'
import type { Balance, OrderState, Side } from '../types'
import type { Fields } from './kraken-private'

export const krakenAccountSocket: SocketRule = accountSocket(
  'wss://ws-auth.kraken.com/v2',
  'spot',
)

type KrakenOrder = {
  cl_ord_id?: string
  status: string
  reason?: string | null
  /** Seconds. */
  opentm: number
  closetm?: number
  descr: {
    pair: string
    type: Side
    ordertype: string
    price: string
    price2: string
  }
  vol: string
  vol_exec: string
  fee: string
  /** What it filled at, on average. */
  price: string
  /** What a trailing one waits for now. */
  stopprice?: string
  reduce_only?: boolean
  oflags?: string
}
type KrakenOrders = Record<string, KrakenOrder>

const STATES: Record<string, OrderState> = {
  closed: 'filled',
  canceled: 'cancelled',
  expired: 'cancelled',
}

/** The first of these that is a price. Some are written as a distance. */
const priceIn = (...texts: Array<string | undefined>): string | null => {
  const found = texts.find(
    (text) => text && /^\d+(\.\d+)?$/.test(text) && Number(text) > 0,
  )
  return found ? plain(found) : null
}

function order([id, raw]: [string, KrakenOrder]): OrderNews {
  const { descr, oflags = '' } = raw
  const kind = kindOf(descr.ordertype)
  const trigger = kind && priceIn(raw.stopprice, descr.price)
  const state = STATES[raw.status] ?? 'open'
  const createdAt = Math.floor(raw.opentm * 1_000)
  const filled = plain(raw.vol_exec)
  return {
    id,
    ownId: raw.cl_ord_id,
    marketId: descr.pair,
    side: descr.type,
    type: isLimit(descr.ordertype) ? 'limit' : 'market',
    price: isLimit(descr.ordertype)
      ? priceIn(kind ? descr.price2 : descr.price)
      : null,
    trigger: kind && trigger ? { kind, price: trigger } : null,
    // One in money has no size in coins until it has bought some.
    size: oflags.includes('viqc') ? filled : plain(raw.vol),
    filled,
    averagePrice: priceIn(raw.price),
    ...(Number(raw.fee) > 0 ? { quoteFee: plain(raw.fee) } : {}),
    reduceOnly: raw.reduce_only ?? false,
    state,
    why: state === 'cancelled' ? reasonOf(raw.reason) : null,
    createdAt,
    updatedAt: raw.closetm ? Math.floor(raw.closetm * 1_000) : createdAt,
  }
}

const orders = (all: KrakenOrders): Array<OrderNews> =>
  Object.entries(all).map(order)

/** Something that changes the account. */
const act = <T>(
  path: string,
  about: Fields,
  read: (result: any) => T,
): Ask<T> => ({ ...own(path, about, read), urgent: true })

const KINDS = { stop: 'stop-loss', target: 'take-profit' } as const

function describe(out: OrderOut): Fields {
  const { trigger, type } = out
  const price = type === 'limit' ? (out.price ?? undefined) : undefined
  const flags = [
    ...(out.postOnly ? ['post'] : []),
    // The size is in the second currency of the pair.
    ...(out.isMoney ? ['viqc'] : []),
  ]
  return {
    ordertype: trigger
      ? `${KINDS[trigger.kind]}${type === 'limit' ? '-limit' : ''}`
      : type,
    type: out.side,
    volume: out.size,
    pair: out.market.id,
    ...(trigger
      ? { price: trigger.price, price2: price, trigger: 'last' }
      : { price }),
    oflags: flags.join(',') || undefined,
    cl_ord_id: out.id,
  }
}

type KrakenMoney = {
  balance: string
  hold_trade: string
  credit?: string
  credit_used?: string
}

const OLD_COINS = /^X(ETC|ETH|LTC|MLN|REP|XBT|XDG|XLM|XMR|XRP|ZEC)$/
const OLD_MONEY =
  /^Z(ARS|AUD|CAD|CLP|COP|DKK|EUR|GBP|GEL|GHS|JPY|LKR|MXN|PLN|SEK|UGX|USD|VND|XOF)$/
const OTHER_NAMES: Record<string, string> = { XBT: 'BTC', XDG: 'DOGE' }

/** The name everybody knows, with what tells it apart from the rest of it. */
function currencyOf(name: string): string {
  const [first, ...rest] = name.split('.')
  const known = first.replace(OLD_COINS, '$1').replace(OLD_MONEY, '$1')
  return [
    coinOf(OTHER_NAMES[known] ?? known),
    // It earns something, and is spent under the name without it.
    ...rest.filter((each) => each !== 'F'),
  ].join('.')
}

const ZERO = decimal(0)

function balances(all: Record<string, KrakenMoney>): Array<Balance> {
  const found = new Map<string, { total: string; available: string }>()
  for (const [name, raw] of Object.entries(all)) {
    const currency = currencyOf(name)
    const there = found.get(currency) ?? { total: '0', available: '0' }
    const total = decimal(raw.balance)
    const left = minus(
      plus(total, decimal(raw.credit ?? '0')),
      plus(decimal(raw.credit_used ?? '0'), decimal(raw.hold_trade)),
    )
    found.set(currency, {
      total: writeDecimal(plus(decimal(there.total), total)),
      available: writeDecimal(
        plus(decimal(there.available), compare(left, ZERO) > 0 ? left : ZERO),
      ),
    })
  }
  return [...found]
    .filter(([, { total }]) => Number(total) !== 0)
    .map(([currency, money]) => ({ currency, ...money }))
}

export const krakenAccount: AccountFile = {
  ...COMMON,
  checkKey: mayDo(['query-funds', 'query-open-trades']),
  marketNames: ({ own: names }) => (names ? [String(names.altname)] : []),
  takesMoney: ({ type, side, hasTrigger }) =>
    type === 'market' && side === 'buy' && !hasTrigger,

  place: (out) =>
    act('AddOrder', describe(out), ({ txid }: { txid: Array<string> }) => {
      if (!txid[0]) throw new Error('An order without a number')
      return { id: txid[0] }
    }),
  tryOut: (out) =>
    act('AddOrder', { ...describe(out), validate: 'true' }, () => {}),
  cancel: (_, id) => [act('CancelOrder', { txid: id }, () => {})],
  order: (_, which) => {
    const first = (all: KrakenOrders) => orders(all).at(0) ?? null
    if ('id' in which) return [own('QueryOrders', { txid: which.id }, first)]
    const about = { cl_ord_id: which.ownId }
    return [
      own('OpenOrders', about, ({ open }: { open: KrakenOrders }) =>
        first(open),
      ),
      own('ClosedOrders', about, ({ closed }: { closed: KrakenOrders }) =>
        first(closed),
      ),
    ]
  },
  openOrders: () => ({
    asks: [
      own('OpenOrders', {}, ({ open }: { open: KrakenOrders }) => orders(open)),
    ],
    read: ([all]: [Array<OrderNews>]) => all,
  }),
  pastOrders: () => ({
    asks: [
      own('ClosedOrders', {}, ({ closed }: { closed: KrakenOrders }) =>
        orders(closed),
      ),
    ],
    read: ([all]: [Array<OrderNews>]) => all,
  }),
  watch: () => [
    {
      name: EXECUTIONS,
      ask: { channel: EXECUTIONS, snap_orders: true, snap_trades: false },
      socket: 'account',
    },
  ],

  balances: () => ({
    asks: [own('BalanceEx', {}, balances)],
    read: ([all]: [Array<Balance>]) => all,
  }),
}
