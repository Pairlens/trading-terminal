// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Coins in a classic account at KuCoin. The other kind of account, for those
 * who have it, is in `kucoin-unified.ts`.
 *
 * What is not obvious about it:
 * - An order that waits for a trigger is a thing apart: another address, a list
 *   of its own, a number that begins with "vs". When its trigger goes off an
 *   order with another number takes its place, and nobody says which one. Only
 *   our own id finds it.
 * - "entry" waits for a price that rises and "loss" for one that falls, for a
 *   purchase as for a sale.
 * - A stop that was cancelled is nowhere any more.
 * - What a trade cost is in no message. The list of trades has it.
 * - Which markets have open orders is asked first, and then each of them.
 * - Money is in an account for trading or in one for keeping it. Only the first
 *   can buy something.
 * - It has no test network. It looks an order over when asked, but not one with
 *   a trigger.
 */

import { decimal, plus, writeDecimal } from '../core/decimal'
import { UnclearOrder } from '../core/order'
import { rises } from '../core/trigger'
import {
  act,
  averageOf,
  classicSocket,
  classicTopic,
  common,
  endOf,
  isUnified,
  own,
  ownPages,
  priceIf,
  triggerOf,
} from './kucoin-private'
import { HOST, above0, momentOf, plain, sideOf } from './kucoin-shared'
import { kucoinUnifiedSpot } from './kucoin-unified'
import type {
  AccountFile,
  Ask,
  Fill,
  News,
  OrderNews,
  OrderOut,
} from '../format'
import type { Balance } from '../types'
import type { Fields, OlderFrame } from './kucoin-shared'

type KucoinOrder = {
  id: string
  clientOid: string | null
  symbol: string
  side: string
  type: string
  price: string
  size: string
  dealSize: string
  dealFunds: string
  fee: string
  feeCurrency: string
  active: boolean
  cancelExist: boolean
  createdAt: number
  lastUpdatedAt: number
}
type KucoinStop = {
  id: string
  clientOid: string | null
  symbol: string
  side: string
  type: string
  price: string | null
  size: string | null
  stop: string
  stopPrice: string
  status: string
  tradeType: string
  createdAt: number
  stopTriggerTime: number | null
}
type KucoinFill = {
  symbol: string
  tradeId: number | string
  orderId: string
  side: string
  price: string
  size: string
  fee: string
  feeCurrency: string
  createdAt: number
}

const ORDERS = `${HOST}/api/v1/hf/orders`
const STOPS = `${HOST}/api/v1/stop-order`

const isStop = (id: string): boolean => id.startsWith('vs')

const WENT_OFF = 'Its trigger went off'

// Reading

function order(raw: KucoinOrder): OrderNews {
  const isMoney = !above0(raw.size)
  const filled = plain(raw.dealSize)
  // Of an order in money there is always a crumb left that buys nothing.
  const isShort = raw.cancelExist && !(isMoney && above0(filled))
  return {
    id: raw.id,
    ownId: raw.clientOid || undefined,
    marketId: raw.symbol,
    side: sideOf(raw.side),
    type: raw.type === 'market' ? 'market' : 'limit',
    price: priceIf(raw.type, raw.price),
    // One in money has no size in coins until it has bought some.
    size: isMoney ? filled : plain(raw.size),
    filled,
    averagePrice: averageOf(raw.dealFunds, raw.dealSize),
    fee: above0(filled)
      ? { amount: plain(raw.fee), currency: raw.feeCurrency }
      : null,
    state: raw.active ? 'open' : endOf(isShort),
    createdAt: raw.createdAt,
    updatedAt: raw.lastUpdatedAt,
  }
}

const isUp = (stop: string): boolean => stop.startsWith('e')

function stop(raw: KucoinStop): OrderNews {
  const wentOff = raw.status === 'TRIGGERED'
  return {
    id: raw.id,
    ownId: raw.clientOid || undefined,
    marketId: raw.symbol,
    side: sideOf(raw.side),
    type: raw.type === 'market' ? 'market' : 'limit',
    price: priceIf(raw.type, raw.price),
    trigger: triggerOf(raw.side, isUp(raw.stop), raw.stopPrice),
    size: raw.size && above0(raw.size) ? plain(raw.size) : '0',
    // What it became has another number, and it does not say which.
    ...(wentOff ? { why: WENT_OFF } : { state: 'open' }),
    createdAt: raw.createdAt,
    updatedAt: raw.stopTriggerTime ?? raw.createdAt,
  }
}

const fill = (raw: KucoinFill): Fill => ({
  id: String(raw.tradeId),
  orderId: raw.orderId,
  ownId: null,
  marketId: raw.symbol,
  side: sideOf(raw.side),
  price: plain(raw.price),
  size: plain(raw.size),
  fee: { amount: plain(raw.fee), currency: raw.feeCurrency },
  ts: raw.createdAt,
})

// The socket

const ON_ORDERS = '/spotMarket/tradeOrdersV2'
const ON_STOPS = '/spotMarket/advancedOrders'

function orderNews(data: any): News {
  const isMarket = data.orderType === 'market'
  const isMoney = !above0(data.originSize)
  const filled = plain(data.filledSize ?? 0)
  const isOver = data.type === 'filled' || data.type === 'canceled'
  const isShort = data.type === 'canceled' && !(isMoney && above0(filled))
  const ts = momentOf(data.ts)
  const side = sideOf(data.side)
  return {
    on: ON_ORDERS,
    orders: [
      {
        id: data.orderId,
        ownId: data.clientOid || undefined,
        marketId: data.symbol,
        side,
        type: isMarket ? 'market' : 'limit',
        price: priceIf(data.orderType, data.price),
        size: isMoney ? filled : plain(data.originSize),
        filled,
        state: isOver ? endOf(isShort) : 'open',
        createdAt: data.orderTime,
        updatedAt: ts,
      },
    ],
    ...(data.type === 'match'
      ? {
          fills: [
            {
              id: String(data.tradeId),
              orderId: data.orderId,
              ownId: data.clientOid || null,
              marketId: data.symbol,
              side,
              price: plain(data.matchPrice),
              size: plain(data.matchSize),
              fee: null,
              ts,
            },
          ],
        }
      : {}),
  }
}

/** Whether it is a market order is not in here, so the core asks for it. */
const stopNews = (data: any): News => ({
  on: ON_STOPS,
  orders: [
    {
      id: data.orderId,
      marketId: data.symbol,
      side: sideOf(data.side),
      trigger: triggerOf(data.side, isUp(data.stop), data.stopPrice),
      ...(data.size && above0(data.size) ? { size: plain(data.size) } : {}),
      ...(data.type === 'triggered'
        ? { why: WENT_OFF }
        : { state: data.type === 'cancel' ? 'cancelled' : 'open' }),
      createdAt: data.createdAt,
      updatedAt: momentOf(data.ts),
    },
  ],
})

function news({ subject, data }: OlderFrame): Array<News> {
  // Orders on borrowed money come by here too.
  if (data.tradeType && data.tradeType !== 'TRADE') return []
  return subject === 'stopOrder' ? [stopNews(data)] : [orderNews(data)]
}

export const kucoinAccountSocket = classicSocket(
  `${HOST}/api/v1/bullet-private`,
  news,
)

// Orders

const placed = ({ orderId }: { orderId: string }) => ({ id: orderId })

function wordsOf(out: OrderOut): Fields {
  const { id, market, side, type, size, isMoney, price, postOnly } = out
  return {
    clientOid: id,
    symbol: market.id,
    side,
    type,
    ...(isMoney ? { funds: size } : { size }),
    ...(price === null ? {} : { price }),
    ...(postOnly ? { postOnly } : {}),
  }
}

const maybe =
  <TRaw, T>(read: (raw: TRaw) => T) =>
  (raw: TRaw | null): T | null =>
    raw && read(raw)

const orderById = (symbol: string, id: string): Ask<OrderNews | null> =>
  own(`${ORDERS}/${id}`, { symbol }, 2, maybe(order))

const orderByOwnId = (symbol: string, ownId: string): Ask<OrderNews | null> =>
  own(`${ORDERS}/client-order/${ownId}`, { symbol }, 2, maybe(order))

function balances(rows: Array<any>): Array<Balance> {
  const found = new Map<string, Balance>()
  for (const { currency, type, balance, available } of rows) {
    // An old account may have two of them for trading.
    if (!type.startsWith('trade')) continue
    const there = found.get(currency) ?? {
      currency,
      total: '0',
      available: '0',
    }
    const add = (a: string, b: string) =>
      writeDecimal(plus(decimal(a), decimal(b)))
    found.set(currency, {
      currency,
      total: add(there.total, balance),
      available: add(there.available, available),
    })
  }
  return [...found.values()]
}

export const kucoinAccount: AccountFile = {
  ...common,
  otherKind: {
    is: isUnified,
    file: kucoinUnifiedSpot,
  },

  takesMoney: ({ type }) => type === 'market',
  place: (out) => {
    const { trigger, side } = out
    if (!trigger) return act('POST', ORDERS, wordsOf(out), placed)
    return act(
      'POST',
      STOPS,
      {
        ...wordsOf(out),
        stop: rises(side, trigger) ? 'entry' : 'loss',
        stopPrice: trigger.price,
      },
      placed,
    )
  },
  tryOut: (out) => {
    if (out.trigger) {
      throw new UnclearOrder(
        'KuCoin has no paper trading. It looks an order over instead, and it does not do that for one with a trigger',
      )
    }
    return act('POST', `${ORDERS}/test`, wordsOf(out), () => {})
  },

  cancel: ({ id: symbol }, id) => [
    isStop(id)
      ? act('DELETE', `${STOPS}/${id}`, {}, () => {})
      : act('DELETE', `${ORDERS}/${id}`, { symbol }, () => {}),
  ],

  order: ({ id: symbol }, which) =>
    'id' in which
      ? [
          isStop(which.id)
            ? own(`${STOPS}/${which.id}`, {}, 3, maybe(stop))
            : orderById(symbol, which.id),
        ]
      : [
          orderByOwnId(symbol, which.ownId),
          own(
            `${STOPS}/queryOrderByClientOid`,
            { clientOid: which.ownId, symbol },
            3,
            (all: Array<KucoinStop> | null) => (all?.[0] ? stop(all[0]) : null),
          ),
        ],
  became: ({ marketId, ownId }) =>
    ownId ? [orderByOwnId(marketId, ownId)] : [],
  forgets: 'waiting',

  openOrders: () => ({
    asks: [
      own(`${ORDERS}/active/symbols`, {}, 2, ({ symbols }) => symbols ?? []),
      ownPages(
        STOPS,
        { pageSize: 500, tradeType: 'TRADE' },
        8,
        { page: 'currentPage', last: 'totalPage' },
        stop,
      ),
    ],
    more: ([symbols]) =>
      symbols.map((symbol: string) =>
        own(
          `${ORDERS}/active`,
          { symbol },
          2,
          (all: Array<KucoinOrder> | null) => (all ?? []).map(order),
        ),
      ),
    read: ([, stops, ...orders]: [Array<string>, ...Array<Array<OrderNews>>]) =>
      [stops, ...orders].flat(),
  }),
  pastOrdersOf: ({ id: symbol }) => ({
    asks: [
      own(`${ORDERS}/done`, { symbol, limit: 100 }, 2, ({ items }) =>
        (items ?? []).map(order),
      ),
    ],
    read: ([all]) => all,
  }),
  fillsOf: ({ id: symbol }, orderId) =>
    own(
      `${HOST}/api/v1/hf/fills`,
      { symbol, orderId, limit: 100 },
      2,
      ({ items }) => (items ?? []).map(fill),
    ),

  watch: () => [classicTopic(ON_ORDERS), classicTopic(ON_STOPS)],

  balances: () => ({
    asks: [own(`${HOST}/api/v1/accounts`, {}, 5, balances)],
    read: ([all]: [Array<Balance>]) => all,
  }),
}
