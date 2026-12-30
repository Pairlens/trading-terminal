// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * A unified account at Bitget, for coins.
 *
 * What is not obvious about it:
 * - Its money pays for coins and for futures alike.
 * - A stop or a target is a "strategy" with a list and a number of its own, and
 *   it says which of the two it is. When it goes off an order takes its place,
 *   and a list of its own says which one.
 * - `qty` of a purchase at market is 0 when it is told, and money when it is
 *   sent.
 * - A key says what kind of account it is for only by a permission, and the
 *   address that says it of every account needs one more.
 */

import {
  PAGE,
  above0,
  act,
  common,
  feeOf,
  isMadeUp,
  nameOf,
  order,
  pages,
  plain,
  signed,
} from './bitget-shared'
import type { Arg, BitgetFee, BitgetFrame } from './bitget-shared'
import type { AccountFile, Ask, News, OrderNews, Topic } from '../format'
import type { Balance, OrderState, Trigger } from '../types'

type BitgetOrder = {
  orderId: string
  clientOid: string
  /** `SPOT` in an answer and `spot` in a message. */
  category: string
  symbol: string
  orderType: string
  side: string
  price: string
  qty: string
  cumExecQty: string
  avgPrice: string
  timeInForce: string
  orderStatus: string
  feeDetail?: Array<BitgetFee> | null
  cancelReason?: string
  createdTime: string
  updatedTime: string
}
type BitgetStrategy = {
  orderId: string
  clientOid: string
  category: string
  symbol: string
  qty: string
  /** Left out by the list of those that are over. */
  side?: string
  /** Only in a message. */
  type?: string
  status: string
  takeProfit?: string
  stopLoss?: string
  tpOrderType?: string
  slOrderType?: string
  tpLimitPrice?: string
  slLimitPrice?: string
  createdTime: string
  updatedTime: string
}
type BitgetList<T> = { list: Array<T> | null; cursor?: string | number }

const TRADE = '/api/v3/trade'
const category = 'SPOT'
const type = 'tpsl'

const isOnCoins = (raw: { category: string }): boolean =>
  raw.category.toUpperCase() === category

// Reading

const answered = (raw: BitgetOrder): OrderNews =>
  order({
    id: raw.orderId,
    ownId: raw.clientOid,
    marketId: raw.symbol,
    side: raw.side,
    lasts: raw.timeInForce,
    type: raw.orderType,
    price: raw.price,
    size: raw.qty,
    filled: raw.cumExecQty,
    averagePrice: raw.avgPrice,
    fee: feeOf(raw.feeDetail ?? undefined),
    status: raw.orderStatus,
    why: raw.cancelReason,
    createdAt: raw.createdTime,
    updatedAt: raw.updatedTime,
  })

/** Nothing for one that went off: what became of it is told elsewhere. */
const STATES: Record<string, OrderState | undefined> = {
  pending: 'open',
  submitting: 'open',
  cancelled: 'cancelled',
  failed: 'cancelled',
}

function strategy(raw: BitgetStrategy): OrderNews {
  const triggers: Array<Trigger> = [
    ...(above0(raw.stopLoss)
      ? [{ kind: 'stop' as const, price: plain(raw.stopLoss as string) }]
      : []),
    ...(above0(raw.takeProfit)
      ? [{ kind: 'target' as const, price: plain(raw.takeProfit as string) }]
      : []),
  ]
  const [first, other = null] = triggers
  const [itsType, itsPrice] =
    first?.kind === 'stop'
      ? [raw.slOrderType, raw.slLimitPrice]
      : [raw.tpOrderType, raw.tpLimitPrice]
  const isLimit = itsType === 'limit'
  const state = STATES[raw.status]
  return {
    id: raw.orderId,
    ownId: raw.clientOid || undefined,
    marketId: raw.symbol,
    // Nobody protects anything but what they have, unless it says so.
    side: raw.side === 'buy' ? 'buy' : 'sell',
    type: isLimit ? 'limit' : 'market',
    price: isLimit ? plain(itsPrice || '0') : null,
    trigger: first ?? null,
    otherTrigger: other,
    size: plain(raw.qty || '0'),
    ...(state ? { state } : {}),
    why:
      raw.status === 'failed'
        ? 'Its trigger went off and Bitget could not place it'
        : null,
    createdAt: Number(raw.createdTime),
    updatedAt: Number(raw.updatedTime),
  }
}

const ON_ORDERS = 'order'
const ON_STRATEGIES = 'strategy-order'

export function bitgetUnifiedNews(
  { arg, data }: Required<BitgetFrame>,
  on: string,
): Array<News> {
  const mine = data.filter(isOnCoins)
  const orders =
    arg.topic === ON_ORDERS
      ? mine.map(answered)
      : mine.filter((raw) => raw.type === type).map(strategy)
  return orders.length > 0 ? [{ on, orders }] : []
}

const topic = (arg: Pick<Arg, 'topic' | 'symbol'>): Topic => {
  const ask: Arg = { instType: 'UTA', ...arg }
  return { name: nameOf(ask), ask, socket: 'unified' }
}

// Which kind of account it is

/** One that is not unified is told so, and a key without the permission too. */
export const isUnified = (): Ask<boolean> => ({
  ...signed('/api/v3/account/settings', {}, ({ accountMode }) =>
    ['unified', 'hybrid', 'switching'].includes(accountMode),
  ),
  orElse: () => ({
    ...signed('/api/v3/account/info', {}, ({ permissions }) =>
      (permissions ?? []).some((each: string) => each.startsWith('uta_')),
    ),
    orElse: () => ({ answer: false }),
  }),
})

// Requests

const rowsOf = <T>({ list }: BitgetList<T>): Array<T> => list ?? []
const after = (_: unknown, { cursor }: BitgetList<unknown>) => ({ cursor })

export const bitgetUnified: AccountFile = {
  ...common,
  checkKey: () =>
    signed('/api/v3/account/info', {}, ({ permType, permissions }) =>
      permType !== 'readonly' && permissions.includes('uta_trade')
        ? null
        : 'This key may only look. Trading needs the permission for orders',
    ),

  place: (out) => {
    const { id, market, side, size, price, postOnly, trigger } = out
    const about = {
      category,
      symbol: market.id,
      side,
      qty: size,
      clientOid: id,
    }
    const read = ({ orderId }: { orderId: string }) => ({ id: orderId })
    if (trigger) {
      const [name, short] =
        trigger.kind === 'stop' ? ['stopLoss', 'sl'] : ['takeProfit', 'tp']
      return act(
        `${TRADE}/place-strategy-order`,
        {
          ...about,
          type,
          tpslMode: 'partial',
          [name]: trigger.price,
          [`${short}TriggerBy`]: 'market',
          [`${short}OrderType`]: out.type,
          ...(price === null ? {} : { [`${short}LimitPrice`]: price }),
        },
        read,
      )
    }
    const isLimit = out.type === 'limit'
    const atOnce = isMadeUp({ ...out, hasTrigger: false })
    return act(
      `${TRADE}/place-order`,
      {
        ...about,
        orderType: isLimit || atOnce ? 'limit' : 'market',
        ...(price !== null && (isLimit || atOnce)
          ? {
              price,
              timeInForce: atOnce ? 'ioc' : postOnly ? 'post_only' : 'gtc',
            }
          : {}),
      },
      read,
    )
  },

  cancel: (_, orderId) => [
    act(`${TRADE}/cancel-order`, { category, orderId }, () => {}),
    act(`${TRADE}/cancel-strategy-order`, { orderId }, () => {}),
  ],
  order: (_, by) => {
    const find = (all: Array<BitgetStrategy>): OrderNews | null => {
      const found = all.find(({ orderId, clientOid }) =>
        'id' in by ? orderId === by.id : clientOid === by.ownId,
      )
      return found ? strategy(found) : null
    }
    return [
      signed(
        `${TRADE}/order-info`,
        'id' in by ? { orderId: by.id } : { clientOid: by.ownId },
        (raw: BitgetOrder | null) => (raw?.orderId ? answered(raw) : null),
      ),
      signed(
        `${TRADE}/unfilled-strategy-orders`,
        { category, type },
        (all: Array<BitgetStrategy> | null) => find(all ?? []),
      ),
      signed(
        `${TRADE}/history-strategy-orders`,
        { category, type, limit: PAGE },
        (data: BitgetList<BitgetStrategy>) => find(rowsOf(data)),
      ),
    ]
  },
  became: ({ id, marketId, side }) => [
    signed(
      `${TRADE}/strategy-sub-orders`,
      { orderId: id },
      (data: BitgetList<{ subOrderId: string }>) => {
        const [placed] = rowsOf(data)
        return placed
          ? { id: placed.subOrderId, marketId, side }
          : // It went off a moment ago, and the list does not say it yet.
            { id, marketId, side, state: 'open' }
      },
    ),
  ],

  openOrders: () => ({
    asks: [
      pages(
        `${TRADE}/unfilled-orders`,
        { category },
        rowsOf<BitgetOrder>,
        after,
      ),
      signed(
        `${TRADE}/unfilled-strategy-orders`,
        { category, type },
        (all: Array<BitgetStrategy> | null) => all ?? [],
      ),
    ],
    read: ([open, waiting]: [Array<BitgetOrder>, Array<BitgetStrategy>]) => [
      ...open.map(answered),
      ...waiting.map(strategy),
    ],
  }),
  pastOrders: () => ({
    asks: [
      signed(
        `${TRADE}/history-orders`,
        { category, limit: PAGE },
        (data: BitgetList<BitgetOrder>) => rowsOf(data).map(answered),
      ),
      signed(
        `${TRADE}/history-strategy-orders`,
        { category, type, limit: PAGE },
        (data: BitgetList<BitgetStrategy>) => rowsOf(data).map(strategy),
      ),
    ],
    read: (all: Array<Array<OrderNews>>) => all.flat(),
  }),
  watch: () => [
    topic({ topic: ON_ORDERS }),
    topic({ topic: ON_STRATEGIES, symbol: 'default' }),
  ],

  balances: () => ({
    asks: [
      signed('/api/v3/account/assets', {}, ({ assets }) =>
        (assets ?? []).map((raw: any): Balance => ({
          currency: raw.coin.toUpperCase(),
          total: plain(raw.balance),
          available: plain(raw.available),
        })),
      ),
    ],
    read: ([all]: [Array<Balance>]) => all,
  }),
}
