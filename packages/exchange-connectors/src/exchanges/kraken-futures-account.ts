// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Kraken, for its futures. All of it goes over one
 * connection, with the same key as coins. The machine that answers requests
 * about futures only knows keys of its own, so nothing is asked there.
 *
 * What is not obvious about it:
 * - It has no test network. An order can be sent to be looked over instead,
 *   and that is all a paper account does.
 * - What there is of orders, positions and money is told to whoever begins to
 *   listen. So asking for it is listening for a moment, on a second connection,
 *   because one connection hears of each thing once.
 * - It tells of the last 50 trades and of no order that ended without one. One
 *   that is neither open nor in there may have been cancelled, or may never
 *   have been there.
 * - A position with leverage of its own has money of its own too. One that
 *   shares the money of the account has no leverage to set.
 */

import { exact } from '../core/json'
import { COMMON, EXECUTIONS, accountSocket, mayDo, say } from './kraken-private'
import { above0, plain } from './kraken-shared'
import type {
  AccountFile,
  Look,
  News,
  OrderNews,
  OrderOut,
  PositionNews,
  SocketRule,
  Topic,
} from '../format'
import type { KrakenFrame } from './kraken-shared'

const ACCOUNT = 'wss://uws.kraken.com/v2/private'
const POSITIONS = 'positions'
const MARGIN = 'margin'

type KrakenPosition = {
  tradeable: string
  /** Below zero when it is short. */
  size: number
  entry_price: number
  mark_price?: number
  pnl?: number
  initial_margin?: number
  maintenance_margin?: number
  liquidation_threshold?: number
  /** Of one that has money of its own. */
  max_fixed_leverage?: number
  cross_max_leverage?: number
}
type KrakenMargin = { portfolio_value: number; available_margin: number }

function position(raw: KrakenPosition): PositionNews {
  const size = Math.abs(raw.size)
  const mark = above0(raw.mark_price)
  return {
    marketId: raw.tradeable,
    side: raw.size < 0 ? 'short' : 'long',
    size,
    entry: above0(raw.entry_price),
    mark,
    liquidation: above0(raw.liquidation_threshold),
    leverage: above0(raw.max_fixed_leverage ?? raw.cross_max_leverage),
    isolated: raw.max_fixed_leverage !== undefined,
    profit: raw.pnl ?? null,
    worth: mark === null ? null : size * mark,
    margin: above0(raw.initial_margin),
    maintenance: above0(raw.maintenance_margin),
  }
}

/** Positions and money. There are older accounts for one coin each as well. */
function rest({
  channel: on = '',
  type,
  data,
  error,
}: KrakenFrame): Array<News> {
  if (on !== POSITIONS && on !== MARGIN) return []
  // It is about its own machine, and passes.
  if (error) return [{ on, refused: error, kind: 'network' }]
  if (on === POSITIONS) {
    const { futures } = data as { futures: Array<KrakenPosition> }
    return [
      { on, positions: futures.filter(({ size }) => size !== 0).map(position) },
    ]
  }
  if ((type as string) !== 'multi_collateral') return []
  const { portfolio_value: total, available_margin: left } =
    data as KrakenMargin
  return [
    {
      on,
      balances: [
        {
          currency: 'USD',
          total: plain(total),
          available: plain(Math.max(0, left)),
        },
      ],
    },
  ]
}

const socket = accountSocket(ACCOUNT, 'derivatives', rest)
export const krakenFuturesSockets: Record<string, SocketRule> = {
  account: socket,
  look: socket,
}

const KINDS = { stop: 'stop-loss', target: 'take-profit' } as const
const FUTURES = { asset_class: 'derivatives' }

function describe(out: OrderOut): Record<string, unknown> {
  const { trigger, type } = out
  return {
    ...FUTURES,
    order_type: trigger
      ? `${KINDS[trigger.kind]}${type === 'limit' ? '-limit' : ''}`
      : type,
    side: out.side,
    order_qty: exact(out.size),
    symbol: out.market.id,
    ...(type === 'limit' && out.price !== null
      ? { limit_price: exact(out.price), time_in_force: 'gtc' }
      : {}),
    ...(trigger
      ? {
          triggers: {
            reference: 'last',
            price: exact(trigger.price),
            price_type: 'static',
          },
        }
      : {}),
    ...(out.postOnly ? { post_only: true } : {}),
    reduce_only: out.reduceOnly,
    cl_ord_id: out.id,
  }
}

const lookAt = (
  channel: string,
  more: Record<string, unknown> = {},
): Topic => ({
  name: channel,
  ask: { channel, ...more },
  socket: 'look',
  anew: true,
})
const ORDERS = lookAt(EXECUTIONS, { snap_orders: true, snap_trades: true })

type OrdersSaid = { orders: Array<OrderNews>; whole?: boolean }
const ordersIn = (news: News): OrdersSaid | null =>
  typeof news === 'object' && 'orders' in news ? news : null

export const krakenFuturesAccount: AccountFile = {
  ...COMMON,
  checkKey: mayDo(['query-funds', 'query-open-trades', 'create-ws-token']),
  leverageIsolates: true,
  forgets: true,

  place: (out) =>
    say(
      'add_order',
      describe(out),
      ({ order_id: id }: { order_id: string }) => {
        if (!id) throw new Error('An order without a number')
        return { id }
      },
    ),
  tryOut: (out) =>
    say('add_order', { ...describe(out), validate: true }, () => {}),
  cancel: (_, id) => [
    say('cancel_order', { ...FUTURES, order_id: [id] }, () => {}),
  ],
  order: (_, which) => {
    const isIt = ({ id, ownId }: OrderNews) =>
      'id' in which ? id === which.id : ownId === which.ownId
    return [
      {
        topic: ORDERS,
        read: (news) => {
          const said = ordersIn(news)
          if (!said) return undefined
          const found = said.orders.find(isIt)
          // First come those that are open and then those that were traded.
          return found ?? (said.whole ? undefined : null)
        },
      } satisfies Look<OrderNews | null>,
    ]
  },
  openOrders: () => ({
    topic: ORDERS,
    read: (news: News) => {
      const said = ordersIn(news)
      return said?.whole ? said.orders : undefined
    },
  }),
  pastOrders: () => ({
    topic: ORDERS,
    read: (news: News) => {
      const said = ordersIn(news)
      return said && !said.whole ? said.orders : undefined
    },
  }),
  watch: () => [
    {
      name: EXECUTIONS,
      ask: { channel: EXECUTIONS, snap_orders: true, snap_trades: false },
      socket: 'account',
    },
  ],

  balances: () => ({
    topic: lookAt(MARGIN),
    read: (news: News) =>
      typeof news === 'object' && 'balances' in news
        ? news.balances
        : undefined,
  }),
  positions: () => ({
    topic: lookAt(POSITIONS, { with_margin: true }),
    read: (news: News) =>
      typeof news === 'object' && 'positions' in news
        ? news.positions
        : undefined,
  }),
  setLeverage: ({ id: symbol }, { times }) => [
    say(
      'set_preference',
      { ...FUTURES, leverage_mode: { symbol, max_leverage: times } },
      () => {},
    ),
  ],
}
