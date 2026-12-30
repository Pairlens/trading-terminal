// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * A unified account at KuCoin, for coins and for futures.
 *
 * What is not obvious about it:
 * - Everything has the same addresses, and says which of the two it is about.
 * - One lot of money pays for both.
 * - An order that waits for a trigger is over when that goes off. A new one
 *   takes its place, without our id. It does say the number of the first.
 * - An order that was cancelled before it filled anything is gone after two
 *   hours, and so is one that waited for a trigger.
 * - An order for futures says whether its position shares the money of the
 *   account, and is refused when the market is set the other way.
 * - Several markets can be set at once, so what became of each is in a list,
 *   under an answer that says yes.
 * - It does not look orders over. Only a classic account can ask for that.
 */

import { rises } from '../core/trigger'
import {
  act,
  common,
  endOf,
  own,
  ownPages,
  priceIf,
  triggerOf,
  unifiedSocket,
  unifiedTopic,
} from './kucoin-private'
import { HOST, above0, momentOf, plain, sideOf } from './kucoin-shared'
import type { AccountFile, Ask, Fill, OrderNews, PositionNews } from '../format'
import type { Balance, Leverage, OrderState } from '../types'
import type { TradeType } from './kucoin-shared'

type KucoinOrder = {
  orderId: string
  clientOid?: string
  symbol: string
  side: string
  orderType: string
  price: string
  size: string
  sizeUnit: string
  status: number | string
  triggerDirection: string
  triggerPrice: string
  /** Which one it was before its trigger went off. */
  triggerOrderId: string
  filledSize: string
  avgPrice: string
  fee: string
  feeCurrency: string
  reduceOnly?: boolean | string
  cancelReason: string
  orderTime: number
  updatedTime: number
}
type KucoinPosition = {
  symbol: string
  marginMode: string
  size: string
  entryPrice: string
  positionValue: string
  positionMargin: string
  markPrice: string
  leverage: string
  unrealizedPnL: string
  maintenanceMargin: string
  liquidationPrice: string
}

const UNIFIED = `${HOST}/api/ua/v2/unified`
const ORDERS = `${UNIFIED}/order`
const ON_ORDERS = 'orderAll'

// Reading

const WENT_OFF = '1'
const STATES: Record<string, OrderState> = {
  '0': 'open',
  '2': 'open',
  '3': 'filled',
  '4': 'open',
  '5': 'cancelled',
  '6': 'cancelled',
}

function order(raw: KucoinOrder): OrderNews {
  const { orderId, triggerOrderId: before } = raw
  const isMarket = raw.orderType === 'MARKET'
  const isMoney = raw.sizeUnit === 'QUOTECCY'
  const filled = plain(raw.filledSize || '0')
  const status = String(raw.status)
  const said = STATES[status]
  // Of an order in money there is always a crumb left that buys nothing.
  const state =
    said === 'cancelled' ? endOf(!(isMoney && above0(filled))) : said
  const hadTrigger = Number(before) > 0
  return {
    ...(hadTrigger ? { id: before, nowId: orderId } : { id: orderId }),
    ownId: raw.clientOid || undefined,
    marketId: raw.symbol,
    side: sideOf(raw.side),
    type: isMarket ? 'market' : 'limit',
    price: priceIf(raw.orderType, raw.price),
    ...(above0(raw.triggerPrice)
      ? {
          trigger: triggerOf(
            raw.side,
            raw.triggerDirection === 'UP',
            raw.triggerPrice,
          ),
        }
      : {}),
    // One in money has no size in coins until it has bought some.
    size: isMoney ? filled : plain(raw.size),
    filled,
    averagePrice: above0(raw.avgPrice) ? plain(raw.avgPrice) : null,
    fee: above0(filled)
      ? { amount: plain(raw.fee || '0'), currency: raw.feeCurrency }
      : null,
    reduceOnly: raw.reduceOnly === true,
    ...(status === WENT_OFF
      ? { why: 'Its trigger went off' }
      : { state, why: (said === 'cancelled' && raw.cancelReason) || null }),
    createdAt: momentOf(raw.orderTime),
    updatedAt: momentOf(raw.updatedTime),
  }
}

/** What its socket calls all that. */
const orderOf = (raw: any): KucoinOrder => ({
  orderId: raw.oi,
  clientOid: raw.ci,
  symbol: raw.s,
  side: raw.S,
  orderType: raw.oT,
  price: raw.p,
  size: raw.q,
  sizeUnit: raw.qU,
  status: raw.os,
  triggerDirection: raw.tD,
  triggerPrice: raw.tP,
  triggerOrderId: raw.toi,
  filledSize: raw.fS,
  avgPrice: raw.aP,
  fee: raw.f,
  feeCurrency: raw.fC,
  reduceOnly: raw.rO,
  cancelReason: raw.cR,
  orderTime: raw.O,
  updatedTime: raw.U,
})

export const kucoinUnifiedSocket = (tradeType: TradeType) =>
  unifiedSocket((channel, raw) =>
    channel === ON_ORDERS && raw.tT === tradeType
      ? [{ on: ON_ORDERS, orders: [order(orderOf(raw))] }]
      : [],
  )

const fill = (raw: any): Fill => ({
  id: raw.tradeId,
  orderId: raw.orderId,
  ownId: raw.clientOid || null,
  marketId: raw.symbol,
  side: sideOf(raw.side),
  price: plain(raw.price),
  size: plain(raw.size),
  fee: { amount: plain(raw.fee || '0'), currency: raw.feeCurrency },
  ts: momentOf(raw.executionTime),
})

const position = (raw: KucoinPosition): PositionNews => ({
  marketId: raw.symbol,
  side: Number(raw.size) > 0 ? 'long' : 'short',
  size: Math.abs(Number(raw.size)),
  entry: above0(raw.entryPrice),
  mark: above0(raw.markPrice),
  liquidation: above0(raw.liquidationPrice),
  leverage: above0(raw.leverage),
  isolated: raw.marginMode !== 'CROSS',
  profit: Number(raw.unrealizedPnL),
  worth: Math.abs(Number(raw.positionValue)),
  margin: above0(raw.positionMargin),
  maintenance: above0(raw.maintenanceMargin),
})

const maybe = (raw: KucoinOrder | null): OrderNews | null =>
  raw?.orderId ? order(raw) : null

const MODE = `${UNIFIED}/position/margin-mode`

/** What only futures have. */
const FUTURES: Partial<AccountFile> = {
  leverageOnOrder: true,
  leverage: ({ id: symbol }) => ({
    asks: [
      own(MODE, { symbol }, 2, ({ items: [{ marginMode }] }) => marginMode),
      own(
        `${UNIFIED}/account/leverage`,
        { tradeType: 'FUTURES', symbol },
        2,
        ([{ leverage }]) => Number(leverage),
      ),
    ],
    read: ([mode, times]): Leverage => ({ times, isolated: mode !== 'CROSS' }),
  }),
  setLeverage: ({ id: symbol }, { times, isolated }, now) => [
    ...(now?.isolated === isolated
      ? []
      : [
          act(
            'POST',
            MODE,
            { symbol, marginMode: isolated ? 'ISOLATED' : 'CROSS' },
            () => {},
          ),
        ]),
    ...(now?.times === times
      ? []
      : [
          act(
            'POST',
            `${UNIFIED}/account/modify-leverage`,
            { symbol, leverage: String(times) },
            () => {},
          ),
        ]),
  ],
  positions: () =>
    own(
      `${UNIFIED}/position/open-list`,
      { pageSize: 200 },
      4,
      (all: Array<KucoinPosition> | null) => (all ?? []).map(position),
    ),
}

function unified(tradeType: TradeType): AccountFile {
  const isSpot = tradeType === 'SPOT'
  const history = (symbol: string, orderFilter: string) =>
    own(
      `${ORDERS}/history`,
      { tradeType, symbol, orderFilter, pageSize: 200 },
      4,
      ({ items }): Array<OrderNews> => (items ?? []).map(order),
    )
  const open = (about: Record<string, string>) =>
    ownPages(
      `${ORDERS}/open-list`,
      { tradeType, ...about, pageSize: 200 },
      4,
      { page: 'pageNumber', last: 'totalPage' },
      order,
    )
  return {
    ...common,
    ...(isSpot ? {} : FUTURES),
    takesMoney: ({ type }) => isSpot && type === 'market',
    place: (out) => {
      const { id, market, side, type, size, isMoney, price } = out
      const { trigger, postOnly, reduceOnly, leverage } = out
      return act(
        'POST',
        `${ORDERS}/place`,
        {
          tradeType,
          clientOid: id,
          symbol: market.id,
          side: side.toUpperCase(),
          orderType: type.toUpperCase(),
          size,
          sizeUnit: isSpot ? (isMoney ? 'QUOTECCY' : 'BASECCY') : 'UNIT',
          ...(price === null ? {} : { price }),
          ...(postOnly ? { postOnly } : {}),
          ...(reduceOnly ? { reduceOnly } : {}),
          ...(isSpot
            ? {}
            : { marginMode: leverage?.isolated ? 'ISOLATED' : 'CROSS' }),
          ...(trigger
            ? {
                triggerDirection: rises(side, trigger) ? 'UP' : 'DOWN',
                triggerPrice: trigger.price,
                triggerPriceType: 'TP',
              }
            : {}),
        },
        ({ orderId }) => ({ id: orderId }),
      )
    },
    tryOut:
      'KuCoin has no paper trading. It looks orders over instead, and only for a classic account. This one is a unified account',
    cancel: ({ id: symbol }, orderId) => [
      act('POST', `${ORDERS}/cancel`, { tradeType, symbol, orderId }, () => {}),
    ],

    order: ({ id: symbol }, which) => [
      own(
        `${ORDERS}/detail`,
        {
          tradeType,
          symbol,
          ...('id' in which
            ? { orderId: which.id }
            : { clientOid: which.ownId }),
        },
        4,
        maybe,
      ),
    ],
    became: ({ id, marketId: symbol }) => {
      const itsOwn = (list: Ask<Array<OrderNews>>): Ask<OrderNews | null> => ({
        ...list,
        orElse: undefined,
        read: (answer) =>
          list.read(answer).find((each) => each.id === id && each.nowId) ??
          null,
      })
      return [
        itsOwn(history(symbol, 'NORMAL')),
        itsOwn(open({ symbol, orderFilter: 'NORMAL' })),
      ]
    },
    forgets: true,

    openOrders: () => ({
      asks: ['NORMAL', 'ADVANCED'].map((orderFilter) => open({ orderFilter })),
      read: (all: Array<Array<OrderNews>>) => all.flat(),
    }),
    pastOrdersOf: ({ id: symbol }) => ({
      asks: ['NORMAL', 'ADVANCED'].map((orderFilter) =>
        history(symbol, orderFilter),
      ),
      read: (all) => all.flat(),
    }),
    fillsOf: ({ id: symbol }, orderId) =>
      own(
        `${ORDERS}/execution`,
        { tradeType, symbol, orderId, pageSize: 200 },
        4,
        ({ items }) => (items ?? []).map(fill),
      ),
    watch: () => [unifiedTopic(ON_ORDERS)],

    balances: () => ({
      asks: [
        own(`${UNIFIED}/account/balance`, {}, 5, ({ accounts }) =>
          accounts.flatMap(({ currencies }: any) =>
            currencies.map(({ currency, equity, available }: any): Balance => ({
              currency,
              total: plain(equity),
              available: plain(available),
              ...(isSpot ? {} : { isShared: true }),
            })),
          ),
        ),
      ],
      read: ([all]: [Array<Balance>]) => all,
    }),
  }
}

export const kucoinUnifiedSpot = unified('SPOT')
export const kucoinUnifiedFutures = unified('FUTURES')
