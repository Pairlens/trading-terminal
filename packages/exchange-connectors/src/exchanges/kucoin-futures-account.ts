// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Futures in a classic account at KuCoin. The other kind of account, for those
 * who have it, is in `kucoin-unified.ts`.
 *
 * What is not obvious about it:
 * - The money for futures is apart from the money for coins, and each dollar
 *   is an account of its own.
 * - Whether a position shares that money is a setting of the market, and an
 *   order has to say the same or is refused.
 * - A position with money of its own takes its leverage from the order that
 *   opens it. Nothing can be set before. One that shares the money has a
 *   setting for it.
 * - An order that waits for a trigger is in a list of its own and keeps its
 *   number when that goes off.
 * - What a trade cost is in no message. The list of trades has it.
 * - It has no test network. It looks orders over when asked.
 */

import { rises } from '../core/trigger'
import {
  act,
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
import { above0, momentOf, plain, sideOf } from './kucoin-shared'
import { kucoinUnifiedFutures } from './kucoin-unified'
import type {
  AccountFile,
  Fill,
  News,
  OrderNews,
  OrderOut,
  PositionNews,
} from '../format'
import type { Balance, Leverage } from '../types'
import type { Fields, OlderFrame } from './kucoin-shared'

type KucoinOrder = {
  id: string
  clientOid: string | null
  symbol: string
  side: string
  type: string
  price: string | null
  size: number | string
  filledSize: number | string
  avgDealPrice: string | null
  stop: string | null
  stopPrice: string | number | null
  isActive: boolean
  cancelExist: boolean
  reduceOnly: boolean
  createdAt: number
  updatedAt: number
}
type KucoinPosition = {
  symbol: string
  isOpen: boolean
  currentQty: number
  avgEntryPrice: number
  markPrice: number
  markValue: number
  liquidationPrice: number
  unrealisedPnl: number
  posMargin: number
  posMaint: number
  marginMode: string
  positionSide: string
  leverage: number | string | null
  realLeverage: number | string | null
}
type KucoinMoney = {
  currency: string
  accountEquity: number
  availableBalance: number
}

const ORDERS = '/api/v1/orders'
/** What it settles in. */
const DOLLARS = ['USDT', 'USDC']

// Reading

const triggerIf = (
  side: string,
  stop: string | null | undefined,
  at: string | number | null | undefined,
) => (stop && at && above0(at) ? triggerOf(side, stop === 'up', at) : null)

const order = (raw: KucoinOrder): OrderNews => ({
  id: raw.id,
  ownId: raw.clientOid || undefined,
  marketId: raw.symbol,
  side: sideOf(raw.side),
  type: raw.type === 'market' ? 'market' : 'limit',
  price: priceIf(raw.type, raw.price),
  trigger: triggerIf(raw.side, raw.stop, raw.stopPrice),
  size: plain(raw.size),
  filled: plain(raw.filledSize),
  averagePrice:
    raw.avgDealPrice && above0(raw.avgDealPrice)
      ? plain(raw.avgDealPrice)
      : null,
  reduceOnly: raw.reduceOnly,
  state: raw.isActive ? 'open' : endOf(raw.cancelExist),
  createdAt: raw.createdAt,
  updatedAt: raw.updatedAt,
})

const fill = (raw: any): Fill => ({
  id: String(raw.tradeId),
  orderId: raw.orderId,
  ownId: null,
  marketId: raw.symbol,
  side: sideOf(raw.side),
  price: plain(raw.price),
  size: plain(raw.size),
  fee: { amount: plain(raw.fee), currency: raw.feeCurrency },
  ts: momentOf(raw.tradeTime),
})

const isIsolated = (mode: string): boolean => mode !== 'CROSS'

/** It says the leverage of a position to the cent, and takes whole numbers. */
const timesOf = (raw: KucoinPosition | undefined): number =>
  Math.max(1, Math.round(Number(raw?.leverage ?? raw?.realLeverage ?? 1)))

const position = (raw: KucoinPosition): PositionNews => ({
  marketId: raw.symbol,
  side: raw.positionSide === 'SHORT' || raw.currentQty < 0 ? 'short' : 'long',
  size: Math.abs(raw.currentQty),
  entry: above0(raw.avgEntryPrice),
  mark: above0(raw.markPrice),
  liquidation: above0(raw.liquidationPrice),
  leverage: above0(raw.leverage ?? raw.realLeverage),
  isolated: isIsolated(raw.marginMode),
  profit: Number(raw.unrealisedPnl),
  worth: Math.abs(raw.markValue),
  margin: above0(raw.posMargin),
  maintenance: above0(raw.posMaint),
})

const money = (raw: KucoinMoney): Balance => ({
  currency: raw.currency,
  total: plain(raw.accountEquity),
  available: plain(Math.max(0, raw.availableBalance)),
})

// The socket

const ON_ORDERS = '/contractMarket/tradeOrders'
const ON_STOPS = '/contractMarket/advancedOrders'

function orderNews(data: any): News {
  const isOver = data.type === 'filled' || data.type === 'canceled'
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
        // Left out of some, and then the core asks for it.
        ...(data.orderType
          ? {
              type: data.orderType === 'market' ? 'market' : 'limit',
              price: priceIf(data.orderType, data.price),
            }
          : {}),
        size: plain(data.size),
        filled: plain(data.filledSize ?? 0),
        state: isOver ? endOf(data.type === 'canceled') : 'open',
        createdAt: momentOf(data.orderTime),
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
      trigger: triggerIf(data.side, data.stop, data.stopPrice),
      state: data.type === 'cancel' ? 'cancelled' : 'open',
      createdAt: data.createdAt,
      updatedAt: momentOf(data.ts),
    },
  ],
})

const news = ({ subject, data }: OlderFrame): Array<News> => [
  subject === 'stopOrder' ? stopNews(data) : orderNews(data),
]

export const kucoinFuturesAccountSocket = classicSocket(
  '/api/v1/bullet-private',
  news,
)

// Orders

function wordsOf(out: OrderOut): Fields {
  const { id, market, side, type, size, price, trigger } = out
  const { postOnly, reduceOnly, leverage } = out
  return {
    clientOid: id,
    symbol: market.id,
    side,
    type,
    size: Number(size),
    marginMode: leverage?.isolated ? 'ISOLATED' : 'CROSS',
    ...(leverage?.isolated && !reduceOnly ? { leverage: leverage.times } : {}),
    ...(price === null ? {} : { price }),
    ...(postOnly ? { postOnly } : {}),
    ...(reduceOnly ? { reduceOnly } : {}),
    ...(trigger
      ? {
          stop: rises(side, trigger) ? 'up' : 'down',
          stopPrice: trigger.price,
          stopPriceType: 'TP',
        }
      : {}),
  }
}

const maybe = (raw: KucoinOrder | null): OrderNews | null => raw && order(raw)

const list = (path: string, about: Fields, weight: number) =>
  ownPages(
    path,
    about,
    weight,
    { page: 'currentPage', last: 'totalPage' },
    order,
  )

export const kucoinFuturesAccount: AccountFile = {
  ...common,
  otherKind: {
    is: isUnified,
    file: kucoinUnifiedFutures,
  },

  place: (out) =>
    act('POST', ORDERS, wordsOf(out), ({ orderId }) => ({ id: orderId })),
  tryOut: (out) => act('POST', `${ORDERS}/test`, wordsOf(out), () => {}),
  cancel: (_, id) => [act('DELETE', `${ORDERS}/${id}`, {}, () => {})],

  order: (_, which) => [
    'id' in which
      ? own(`${ORDERS}/${which.id}`, {}, 5, maybe)
      : own(`${ORDERS}/byClientOid`, { clientOid: which.ownId }, 5, maybe),
  ],
  openOrders: () => ({
    asks: [
      list(ORDERS, { status: 'active', pageSize: 1_000 }, 2),
      list('/api/v1/stopOrders', { pageSize: 1_000 }, 6),
    ],
    read: (all: Array<Array<OrderNews>>) => all.flat(),
  }),
  pastOrders: () => ({
    asks: [
      own('/api/v1/recentDoneOrders', {}, 5, (all: Array<KucoinOrder> | null) =>
        (all ?? []).map(order),
      ),
    ],
    read: ([all]: [Array<OrderNews>]) => all,
  }),
  fillsOf: ({ id: symbol }, orderId) =>
    own('/api/v1/fills', { symbol, orderId, pageSize: 1_000 }, 5, ({ items }) =>
      (items ?? []).map(fill),
    ),

  watch: () => [classicTopic(ON_ORDERS), classicTopic(ON_STOPS)],

  balances: () => ({
    asks: DOLLARS.map((currency) =>
      own('/api/v1/account-overview', { currency }, 5, money),
    ),
    read: (all: Array<Balance>) =>
      all.filter(({ total }) => Number(total) !== 0),
  }),
  positions: () =>
    own('/api/v1/positions', {}, 2, (all: Array<KucoinPosition> | null) =>
      (all ?? []).filter(({ isOpen }) => isOpen).map(position),
    ),

  leverageOnOrder: true,
  leverage: ({ id: symbol }) => ({
    asks: [
      own('/api/v2/position/getMarginMode', { symbol }, 2, ({ marginMode }) =>
        isIsolated(marginMode),
      ),
    ],
    more: ([isolated]) => [
      isolated
        ? own('/api/v2/position', { symbol }, 2, (all) =>
            timesOf(all?.find((each: KucoinPosition) => each.isOpen)),
          )
        : own('/api/v2/getCrossUserLeverage', { symbol }, 2, (raw) =>
            Number(raw.leverage),
          ),
    ],
    read: ([isolated, times]): Leverage => ({ times, isolated }),
  }),
  setLeverage: ({ id: symbol }, { times, isolated }, now) => [
    ...(now?.isolated === isolated
      ? []
      : [
          act(
            'POST',
            '/api/v2/position/changeMarginMode',
            { symbol, marginMode: isolated ? 'ISOLATED' : 'CROSS' },
            () => {},
          ),
        ]),
    // One with money of its own gets it from the order.
    ...(isolated
      ? []
      : [
          act(
            'POST',
            '/api/v2/changeCrossUserLeverage',
            { symbol, leverage: String(times) },
            () => {},
          ),
        ]),
  ],
}
