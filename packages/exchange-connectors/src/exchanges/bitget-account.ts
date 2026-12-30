// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * A classic account at Bitget, for coins.
 *
 * What is not obvious about it:
 * - Every account began as one of these, and Bitget moves them to unified ones.
 *   Neither kind answers to the requests of the other.
 * - An order that waits for a trigger is a thing apart, with a list and a number
 *   of its own. When it goes off an order takes its place. Only a list of its
 *   own says which one that is.
 * - Such an order does not say whether it is a stop or a target. It is told a
 *   price, and goes by where the market is at that moment.
 * - In the list of open orders `priceAvg` is the price of the order, and what
 *   it filled at is `basePrice`. Everywhere else `priceAvg` is that.
 * - A purchase at market is sized in money and a sale in coins. A purchase of so
 *   many coins goes as a limit order that takes what is there.
 * - A no to cancelling what waits for a trigger is told as a yes that failed.
 * - What a trade cost is a text within the answer, with a part paid in BGB and a
 *   part paid in what was bought.
 */

import { decimal, plus, writeDecimal } from '../core/decimal'
import { kindOf } from '../core/trigger'
import {
  PAGE,
  act,
  common,
  feeOf,
  get,
  isMadeUp,
  nameOf,
  order,
  pages,
  plain,
  signed,
} from './bitget-shared'
import { bitgetUnified, isUnified } from './bitget-unified'
import type { Arg, BitgetFee, BitgetFrame } from './bitget-shared'
import type { AccountFile, Ask, Asks, News, OrderNews, Topic } from '../format'
import type { Balance, OrderState, Side } from '../types'

type BitgetOrder = {
  symbol: string
  orderId: string
  clientOid: string
  price?: string
  priceAvg: string
  size: string
  orderType: string
  force?: string
  side: string
  status: string
  baseVolume: string
  baseCoin?: string
  quoteCoin?: string
  feeDetail?: string
  cancelReason?: string
  cTime: string
  uTime: string
}
type BitgetOpenOrder = BitgetOrder & { basePrice: string }
type BitgetOrderNews = {
  instId: string
  orderId: string
  clientOid: string
  price?: string
  /** In money for a purchase at market. */
  newSize: string
  orderType: string
  force: string
  side: string
  accBaseVolume: string
  priceAvg: string
  status: string
  feeDetail?: Array<BitgetFee>
  cTime: string
  uTime: string
}
/** One that waits for its trigger, or did. */
type BitgetPlan = {
  orderId: string
  clientOid: string
  symbol: string
  size: string
  executePrice: string
  triggerPrice: string
  status: string
  orderType: string
  side: string
  /** `size` is money when this is `total`. */
  planType: string
  cTime: string
  uTime: string
}
type BitgetPlans = { orderList: Array<BitgetPlan> | null }
type BitgetPlanNews = Pick<
  BitgetPlan,
  'orderId' | 'clientOid' | 'side' | 'status'
> & { instId: string }
type BitgetSubOrder = { orderId: string; status: string }

const TRADE = '/api/v2/spot/trade'

// Reading

type Fees = Record<string, { feeCoinCode: string; totalFee: number } | null> & {
  /** `d` was paid in BGB, `r` in what the order got. */
  newFees?: { d: number; r: number }
}

function feesOf({ feeDetail, side, ...raw }: BitgetOrder): Array<BitgetFee> {
  if (!feeDetail) return []
  const { newFees, ...before } = JSON.parse(feeDetail) as Fees
  if (!newFees) {
    return Object.values(before).flatMap((each) =>
      each ? [{ feeCoin: each.feeCoinCode, fee: String(each.totalFee) }] : [],
    )
  }
  const got = side === 'buy' ? raw.baseCoin : raw.quoteCoin
  return [
    { feeCoin: 'BGB', fee: String(newFees.d) },
    ...(got ? [{ feeCoin: got, fee: String(newFees.r) }] : []),
  ]
}

const answered = (raw: BitgetOrder): OrderNews =>
  order({
    id: raw.orderId,
    ownId: raw.clientOid,
    marketId: raw.symbol.toUpperCase(),
    side: raw.side,
    lasts: raw.force,
    type: raw.orderType,
    price: raw.price,
    size: raw.size,
    filled: raw.baseVolume,
    averagePrice: raw.priceAvg,
    fee: feeOf(feesOf(raw)),
    status: raw.status,
    why: raw.cancelReason,
    createdAt: raw.cTime,
    updatedAt: raw.uTime,
  })

const waiting = ({ priceAvg, basePrice, ...raw }: BitgetOpenOrder): OrderNews =>
  answered({ ...raw, price: priceAvg, priceAvg: basePrice })

const told = (raw: BitgetOrderNews): OrderNews =>
  order({
    id: raw.orderId,
    ownId: raw.clientOid,
    marketId: raw.instId,
    side: raw.side,
    lasts: raw.force,
    type: raw.orderType,
    price: raw.price,
    size: raw.newSize,
    filled: raw.accBaseVolume,
    averagePrice: raw.priceAvg,
    fee: feeOf(raw.feeDetail),
    status: raw.status,
    createdAt: raw.cTime,
    updatedAt: raw.uTime,
  })

const sideOf = (side: string): Side => (side === 'sell' ? 'sell' : 'buy')

/** Nothing for one that went off: what became of it is told elsewhere. */
const PLAN_STATES: Record<string, OrderState | undefined> = {
  live: 'open',
  not_trigger: 'open',
  executing: 'open',
  cancelled: 'cancelled',
  fail_execute: 'cancelled',
}

/** `last` is the last price. Null of one that is over, or when nobody knows. */
function plan(raw: BitgetPlan, last: number | null): OrderNews {
  const side = sideOf(raw.side)
  const isAtMarket = raw.orderType === 'market'
  const price = plain(raw.triggerPrice)
  const state = PLAN_STATES[raw.status]
  return {
    id: raw.orderId,
    ownId: raw.clientOid || undefined,
    marketId: raw.symbol.toUpperCase(),
    side,
    type: isAtMarket ? 'market' : 'limit',
    price: isAtMarket ? null : plain(raw.executePrice),
    // As long as it waits its price is still ahead, on one side or the other.
    ...(last === null
      ? {}
      : { trigger: { kind: kindOf(side, Number(price) > last), price } }),
    // One in money has no size in coins.
    size: raw.planType === 'total' ? '0' : plain(raw.size),
    ...(state ? { state } : {}),
    why:
      raw.status === 'fail_execute'
        ? 'Its trigger went off and Bitget could not place it'
        : null,
    createdAt: Number(raw.cTime),
    updatedAt: Number(raw.uTime),
  }
}

/** Only that something happened to it. The core asks for the rest. */
const planNews = (raw: BitgetPlanNews): OrderNews => {
  const state = PLAN_STATES[raw.status]
  return {
    id: raw.orderId,
    ownId: raw.clientOid || undefined,
    marketId: raw.instId,
    side: sideOf(raw.side),
    ...(state ? { state } : {}),
  }
}

const ON_ORDERS = 'orders'
const ON_PLANS = 'orders-algo'

export const bitgetAccountNews = (
  { arg, data }: Required<BitgetFrame>,
  on: string,
): Array<News> => [
  { on, orders: data.map(arg.channel === ON_PLANS ? planNews : told) },
]

const topic = (channel: string): Topic => {
  const arg: Arg = { instType: 'SPOT', channel, instId: 'default' }
  return { name: nameOf(arg), ask: arg, socket: 'classic' }
}

// Requests

const OPEN_PLANS = `${TRADE}/current-plan-order`

const rowsOf = ({ orderList }: BitgetPlans) => orderList ?? []

type LastPrice = [symbol: string, last: number | null]

/** The last price of a market, for what waits there. */
const lastOf = (symbol: string): Ask<LastPrice> => ({
  ...get(
    '/api/v3/market/tickers',
    { category: 'SPOT', symbol },
    ([{ lastPrice }]): LastPrice => [symbol, Number(lastPrice)],
  ),
  // One that was taken off its list must not hide the others.
  orElse: () => ({ answer: [symbol, null] }),
})

/** Those of a list that still wait, once it is known where the prices are. */
const openPlans = (
  list: Ask<Array<BitgetPlan>>,
): Asks<Array<OrderNews>> & { more: (answers: any) => Array<Ask<any>> } => ({
  asks: [list],
  more: ([all]: [Array<BitgetPlan>]) =>
    [...new Set(all.map(({ symbol }) => symbol.toUpperCase()))].map(lastOf),
  read: ([all, ...prices]: [Array<BitgetPlan>, ...Array<LastPrice>]) => {
    const last = new Map(prices)
    return all.map((raw) =>
      plan(raw, last.get(raw.symbol.toUpperCase()) ?? null),
    )
  },
})

const which = (by: { id: string } | { ownId: string }) =>
  'id' in by
    ? ({ orderId }: Pick<BitgetPlan, 'orderId' | 'clientOid'>) =>
        orderId === by.id
    : ({ clientOid }: Pick<BitgetPlan, 'orderId' | 'clientOid'>) =>
        clientOid === by.ownId

export const bitgetAccount: AccountFile = {
  ...common,
  otherKind: { is: isUnified, file: bitgetUnified },
  checkKey: () =>
    signed('/api/v2/spot/account/info', {}, ({ authorities }) =>
      authorities.includes('stow')
        ? null
        : 'This key may only look. Trading needs the permission for spot orders',
    ),
  triggersByPrice: true,

  place: (out) => {
    const { id, market, side, type, size, price, postOnly, trigger } = out
    const about = { symbol: market.id, side, clientOid: id, size }
    const read = ({ orderId }: { orderId: string }) => ({ id: orderId })
    if (trigger) {
      return act(
        `${TRADE}/place-plan-order`,
        {
          ...about,
          triggerPrice: trigger.price,
          triggerType: 'fill_price',
          orderType: type,
          planType: 'amount',
          ...(price === null ? {} : { executePrice: price }),
        },
        read,
      )
    }
    const isLimit = type === 'limit'
    const atOnce = isMadeUp({ ...out, hasTrigger: false })
    return act(
      `${TRADE}/place-order`,
      {
        ...about,
        orderType: isLimit || atOnce ? 'limit' : 'market',
        force: atOnce ? 'ioc' : postOnly ? 'post_only' : 'gtc',
        ...(price !== null && (isLimit || atOnce) ? { price } : {}),
      },
      read,
    )
  },

  cancel: ({ id: symbol }, orderId) => [
    act(`${TRADE}/cancel-order`, { symbol, orderId }, () => {}),
    act(`${TRADE}/cancel-plan-order`, { orderId }, () => {}),
  ],
  order: ({ id: symbol }, by) => {
    const is = which(by)
    const waits = openPlans(
      signed(OPEN_PLANS, { symbol, limit: PAGE }, (data) =>
        rowsOf(data).filter(is),
      ),
    )
    return [
      signed(
        `${TRADE}/orderInfo`,
        'id' in by ? { orderId: by.id } : { clientOid: by.ownId },
        (all: Array<BitgetOrder> | null) =>
          all?.[0] ? answered(all[0]) : null,
      ),
      { ...waits, read: (answers: any) => waits.read(answers).at(0) ?? null },
      signed(`${TRADE}/history-plan-order`, { symbol, limit: PAGE }, (data) => {
        const found = rowsOf(data).find(is)
        return found ? plan(found, null) : null
      }),
    ]
  },
  became: ({ id, marketId, side }) => [
    signed(
      `${TRADE}/plan-sub-order`,
      { planOrderId: id },
      (all: Array<BitgetSubOrder> | null) => {
        const placed = all?.find(({ status }) => status === 'success')
        if (placed?.orderId) return { id: placed.orderId, marketId, side }
        const isOver = all?.some(({ status }) =>
          ['fail', 'cancelled'].includes(status),
        )
        // It went off a moment ago, and the list does not say it yet.
        return isOver ? null : { id, marketId, side, state: 'open' }
      },
    ),
  ],

  openOrders: () => {
    const plans = openPlans(
      pages(OPEN_PLANS, {}, rowsOf, ({ orderId }) => ({ idLessThan: orderId })),
    )
    const orders = pages(
      `${TRADE}/unfilled-orders`,
      {},
      (all: Array<BitgetOpenOrder> | null) => all ?? [],
      ({ orderId }) => ({ idLessThan: orderId }),
    )
    return {
      asks: [...plans.asks, orders],
      more: plans.more,
      read: ([all, open, ...prices]: [
        Array<BitgetPlan>,
        Array<BitgetOpenOrder>,
        ...Array<unknown>,
      ]) => [...plans.read([all, ...prices]), ...open.map(waiting)],
    }
  },
  pastOrders: () => ({
    asks: [
      signed(
        `${TRADE}/history-orders`,
        { limit: PAGE },
        (all: Array<BitgetOrder> | null) => (all ?? []).map(answered),
      ),
      signed(`${TRADE}/history-plan-order`, { limit: PAGE }, (data) =>
        rowsOf(data).map((raw) => plan(raw, null)),
      ),
    ],
    read: (all: Array<Array<OrderNews>>) => all.flat(),
  }),
  watch: () => [topic(ON_ORDERS), topic(ON_PLANS)],

  balances: () => ({
    asks: [
      signed('/api/v2/spot/account/assets', {}, (all: Array<any>) =>
        all.map(({ coin, available, frozen, locked }): Balance => ({
          currency: coin.toUpperCase(),
          total: [frozen, locked].reduce(
            (sum, held) => writeDecimal(plus(decimal(sum), decimal(held))),
            available,
          ),
          available: plain(available),
        })),
      ),
    ],
    read: ([all]: [Array<Balance>]) => all,
  }),
}
