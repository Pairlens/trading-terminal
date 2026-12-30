// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders on HTX, for coins.
 *
 * What is not obvious about it:
 * - Every order names the number of the account it is for, which has to be asked
 *   for first.
 * - A purchase at market is an amount of money, always. One of so many coins goes
 *   as a limit order that takes what is there and leaves nothing behind.
 * - What waits for a trigger is kept apart and has no number: it goes by our id.
 *   When its price comes it is placed as an ordinary order under that id, with a
 *   number of its own.
 * - It is told the price to wait for and not from which side.
 * - A web page may read all of an account but that.
 * - An order says what it was filled at, and only its trades say what that cost.
 *   A part of a fee may be paid in points or in HTX.
 * - Orders that are over can be asked for by our id for two hours, and are in its
 *   history for two days.
 */

import { decimal, divide, plus, writeDecimal } from '../core/decimal'
import { kindOf } from '../core/trigger'
import {
  above0,
  act,
  common,
  get,
  lettersOf,
  plain,
  signed,
} from './htx-shared'
import { htxUnified } from './htx-unified'
import type {
  AccountFile,
  Ask,
  Asks,
  Fill,
  News,
  OrderNews,
  OrderShape,
} from '../format'
import type { Balance, Key, OrderState, Side } from '../types'

type HtxOrder = {
  id: number | string
  symbol: string
  'client-order-id'?: string
  'account-id': number | string
  source: string
  /** `buy-limit`, `sell-market`, `buy-ioc` and so on. */
  type: string
  /** In money when it buys at market. */
  amount: string
  price?: string
  state: string
  'created-at': number
  'finished-at'?: number
  'canceled-at'?: number
  'updated-at'?: number
  // Two ways to say the same, one for each list.
  'field-amount'?: string
  'filled-amount'?: string
  'field-cash-amount'?: string
  'filled-cash-amount'?: string
}
type HtxTraded = {
  symbol: string
  'order-id': number | string
  'trade-id': number | string
  type: string
  source: string
  price: string
  'filled-amount': string
  'filled-fees': string
  'fee-currency': string
  'filled-points': string
  'fee-deduct-currency': string
  'created-at': number
}
/** One that waits for its trigger, or did. */
type HtxWaiting = {
  clientOrderId: string
  symbol: string
  orderSide: Side
  orderType: 'limit' | 'market'
  timeInForce: string
  orderPrice?: string
  orderSize?: string
  orderValue?: string
  stopPrice: string
  orderStatus: string
  /** What it became. */
  orderId?: number | string
  errMessage?: string
  orderOrigTime: number
  lastActTime?: number
}
type HtxOrderNews = {
  eventType: 'trigger' | 'deletion' | 'creation' | 'trade' | 'cancellation'
  symbol: string
  clientOrderId?: string
  orderStatus: string
  lastActTime?: number
  // Of one that waited for its trigger.
  orderSide?: Side
  errMessage?: string
  // Of all the others.
  orderId: number | string
  orderSource?: string
  type: string
  orderPrice?: string
  orderSize?: string
  orderCreateTime?: number
  // Of a trade.
  tradeId?: number | string
  tradePrice?: string
  tradeVolume?: string
  tradeTime?: number
  /** In money when it buys at market. */
  execAmt?: string
}
type HtxTradeNews = {
  symbol: string
  orderId: number | string
  clientOrderId?: string
  tradeId: number | string
  tradePrice: string
  tradeVolume: string
  tradeTime: number
  orderSide: Side
  source: string
  transactFee: string
  feeCurrency: string
  feeDeduct?: string
  feeDeductType?: string
}

// Reading

const STATES: Record<string, OrderState | undefined> = {
  filled: 'filled',
  'partial-canceled': 'cancelled',
  canceled: 'cancelled',
}

/** `buy-ioc` and its like: what it does, and how. */
function kindOfOrder(type: string) {
  const [side, ...how] = type.split('-')
  const words = how.join('-')
  const does: Side = side === 'sell' ? 'sell' : 'buy'
  return {
    side: does,
    // One that takes what is there is how a purchase of coins leaves here.
    isAtMarket: words === 'market' || words === 'ioc',
    isMoney: type === 'buy-market',
  }
}

/** Orders on borrowed money are in accounts of their own. */
const isOurs = (source: string | undefined): boolean =>
  !source?.includes('margin')

/** How many digits the price of several trades together gets. */
const PLACES = 12

/** It says neither the fee nor its currency in one place. Its trades do. */
function order(raw: HtxOrder): OrderNews {
  const { side, isAtMarket, isMoney } = kindOfOrder(raw.type)
  const filled = plain(raw['filled-amount'] ?? raw['field-amount'])
  const worth = plain(raw['filled-cash-amount'] ?? raw['field-cash-amount'])
  const hasTraded = above0(filled) !== null
  const state = STATES[raw.state] ?? 'open'
  return {
    id: String(raw.id),
    ownId: raw['client-order-id'] || undefined,
    marketId: raw.symbol,
    side,
    type: isAtMarket ? 'market' : 'limit',
    price: isAtMarket ? null : plain(raw.price),
    // One in money has no size in coins until it has bought some.
    size: isMoney ? filled : plain(raw.amount),
    filled,
    averagePrice: hasTraded
      ? writeDecimal(divide(decimal(worth), decimal(filled), PLACES))
      : null,
    // A crumb of the money is always left.
    state: state === 'cancelled' && isMoney && hasTraded ? 'filled' : state,
    createdAt: raw['created-at'],
    updatedAt: Math.max(
      raw['created-at'],
      raw['finished-at'] ?? 0,
      raw['canceled-at'] ?? 0,
      raw['updated-at'] ?? 0,
    ),
  }
}

/** What it was paid in, when that was not what the trade brought. */
const COINS: Record<string, string | undefined> = {
  ht: 'HTX',
  htx: 'HTX',
  hbpoint: 'POINT',
  point: 'POINT',
}

function feeOf(
  paid: string,
  currency: string,
  inOther: string | undefined,
  other: string | undefined,
): Fill['fee'] {
  if (inOther && above0(inOther) !== null) {
    const name = other ?? ''
    return {
      amount: plain(inOther),
      currency: COINS[name] ?? name.toUpperCase(),
    }
  }
  return { amount: plain(paid), currency: currency.toUpperCase() }
}

const fill = (raw: HtxTraded): Fill => ({
  id: String(raw['trade-id']),
  orderId: String(raw['order-id']),
  ownId: null,
  marketId: raw.symbol,
  side: kindOfOrder(raw.type).side,
  price: plain(raw.price),
  size: plain(raw['filled-amount']),
  fee: feeOf(
    raw['filled-fees'],
    raw['fee-currency'],
    raw['filled-points'],
    raw['fee-deduct-currency'],
  ),
  ts: raw['created-at'],
})

/** Nothing for one that went off: what became of it is told elsewhere. */
const waitingState = (raw: HtxWaiting): Partial<OrderNews> => {
  switch (raw.orderStatus) {
    case 'canceled':
      return { state: 'cancelled' }
    case 'rejected':
      return { state: 'refused', why: whyNot(raw.errMessage) }
    case 'triggered':
      return raw.orderId ? { nowId: String(raw.orderId) } : {}
    default:
      return { state: 'open' }
  }
}

const whyNot = (said: string | undefined): string =>
  `Its price came and HTX could not place it${said ? `: ${said}` : ''}`

/** `last` is the last price. Null of one that is over, or when nobody knows. */
function waiting(raw: HtxWaiting, last: number | null): OrderNews {
  const { orderSide: side, clientOrderId: id } = raw
  const isAtMarket = raw.orderType === 'market' || raw.timeInForce === 'ioc'
  const price = plain(raw.stopPrice)
  return {
    id,
    ownId: id,
    marketId: raw.symbol,
    side,
    type: isAtMarket ? 'market' : 'limit',
    price: isAtMarket ? null : plain(raw.orderPrice),
    // As long as it waits its price is still ahead, on one side or the other.
    ...(last === null
      ? {}
      : { trigger: { kind: kindOf(side, Number(price) > last), price } }),
    // One in money has no size in coins.
    size: plain(raw.orderSize),
    createdAt: raw.orderOrigTime,
    updatedAt: raw.lastActTime ?? raw.orderOrigTime,
    ...waitingState(raw),
  }
}

// What it tells by itself

const ON_ORDERS = 'orders#*'
const ON_TRADES = 'trade.clearing#*#0'

function orderNews(raw: HtxOrderNews): News {
  const on = ON_ORDERS
  const { eventType, symbol: marketId, clientOrderId: ownId } = raw
  if (eventType === 'trigger' || eventType === 'deletion') {
    const isRefused = eventType === 'trigger'
    const news: OrderNews = {
      id: ownId ?? '',
      ownId,
      marketId,
      side: raw.orderSide ?? 'buy',
      state: isRefused ? 'refused' : 'cancelled',
      ...(isRefused ? { why: whyNot(raw.errMessage) } : {}),
      updatedAt: raw.lastActTime,
    }
    return { on, orders: [news] }
  }
  const { side, isAtMarket, isMoney } = kindOfOrder(raw.type)
  const id = String(raw.orderId)
  const state = STATES[raw.orderStatus] ?? 'open'
  const traded: Array<Fill> = raw.tradeId
    ? [
        {
          id: String(raw.tradeId),
          orderId: id,
          ownId: ownId || null,
          marketId,
          side,
          price: plain(raw.tradePrice),
          size: plain(raw.tradeVolume),
          // The other list says it a moment later.
          fee: null,
          ts: raw.tradeTime ?? 0,
        },
      ]
    : []
  const news: OrderNews = {
    id,
    ownId: ownId || undefined,
    marketId,
    side,
    type: isAtMarket ? 'market' : 'limit',
    price: isAtMarket ? null : plain(raw.orderPrice),
    // One in money has no size, and what it bought is what its trades add up to.
    ...(isMoney
      ? { size: '0' }
      : { size: plain(raw.orderSize), filled: plain(raw.execAmt) }),
    state:
      state === 'cancelled' && isMoney && above0(raw.execAmt) !== null
        ? 'filled'
        : state,
    createdAt: raw.orderCreateTime,
    updatedAt: raw.tradeTime ?? raw.lastActTime ?? raw.orderCreateTime,
  }
  return { on, orders: [news], fills: traded }
}

const tradeNews = (raw: HtxTradeNews): Fill => ({
  id: String(raw.tradeId),
  orderId: String(raw.orderId),
  ownId: raw.clientOrderId || null,
  marketId: raw.symbol,
  side: raw.orderSide,
  price: plain(raw.tradePrice),
  size: plain(raw.tradeVolume),
  fee: feeOf(
    raw.transactFee,
    raw.feeCurrency,
    raw.feeDeduct,
    raw.feeDeductType,
  ),
  ts: raw.tradeTime,
})

/** What it tells of every market may come under the name of that one. */
export function htxAccountNews(
  data: HtxOrderNews | HtxTradeNews,
  name: string,
): Array<News> {
  if (name.startsWith('orders#')) {
    const news = data as HtxOrderNews
    return isOurs(news.orderSource) ? [orderNews(news)] : []
  }
  const traded = data as HtxTradeNews
  return isOurs(traded.source)
    ? [{ on: ON_TRADES, fills: [tradeNews(traded)] }]
    : []
}

// Requests

const STOPS = '/v2/algo-orders'

const account = ({ accountId }: Key) => Number(accountId)

type LastPrice = [symbol: string, last: number | null]

/** The last price of a market, for what waits there. */
const lastOf = (symbol: string): Ask<LastPrice> => ({
  ...get('/market/trade', { symbol }, () => null),
  read: ({ tick }) => [symbol, Number(tick.data[0].price)],
  // One that was taken off its list must not hide the others.
  orElse: () => ({ answer: [symbol, null] }),
})

/** Those of a list that still wait, once it is known where the prices are. */
const stops = (list: Ask<Array<HtxWaiting>>): Asks<Array<OrderNews>> => ({
  asks: [list],
  more: ([all]: [Array<HtxWaiting>]) =>
    [...new Set(all.filter(isWaiting).map(({ symbol }) => symbol))].map(lastOf),
  read: ([all, ...prices]: [Array<HtxWaiting>, ...Array<LastPrice>]) => {
    const last = new Map(prices)
    return all.map((raw) => waiting(raw, last.get(raw.symbol) ?? null))
  },
})
const isWaiting = ({ orderStatus }: HtxWaiting) => orderStatus === 'created'

const stop = (id: string): Asks<OrderNews | null> => {
  const found = stops({
    ...signed(`${STOPS}/specific`, { clientOrderId: id }, (raw) =>
      raw ? [raw] : [],
    ),
    needsApp: { answers: { data: null } },
  })
  return { ...found, read: (answers: any) => found.read(answers)[0] ?? null }
}

/** The number of an order. What waits for its trigger goes by our id. */
const isNumber = (id: string): boolean => /^\d+$/.test(id)

/** A purchase of so many coins at market, which it has no order for. */
const isMadeUp = ({
  type,
  side,
  isMoney,
}: Pick<OrderShape, 'type' | 'side' | 'isMoney'>): boolean =>
  type === 'market' && side === 'buy' && !isMoney

/** Farther than this from the price no order of ours goes. It takes 10%. */
const FAR = 0.05

const MOST = 500

export const htxAccount: AccountFile = {
  ...common,
  otherKind: { is: ({ paper }) => paper, file: htxUnified },
  about: [
    () =>
      signed(
        '/v1/account/accounts',
        {},
        (all: Array<{ id: number | string; type: string }>): Key => {
          const spot = all.find(({ type }) => type === 'spot')
          if (!spot) throw new Error('No spot account')
          return { accountId: String(spot.id) }
        },
      ),
  ],
  checkKey: ({ apiKey }) => ({
    asks: [signed('/v2/user/uid', {}, (uid) => uid)],
    more: ([uid]: [number]) => [
      {
        ...signed(
          '/v2/user/api-key',
          { uid, accessKey: apiKey },
          ([{ permission }]) => String(permission),
        ),
        // A sub-account may not ask what its key may do.
        orElse: () => ({ answer: 'trade' }),
      },
    ],
    read: ([, permission]: [number, string]) =>
      permission.includes('trade')
        ? null
        : 'This key may only look. Trading needs the permission "Trade"',
  }),

  ownId: (id) => lettersOf(id, /^[\w-]+$/, 64),
  worstPrice: { market: FAR, trigger: FAR, for: isMadeUp },
  takesMoney: ({ type, side }) => type === 'market' && side === 'buy',
  triggersByPrice: true,

  place: (out, key) => {
    const { id, market, side, type, size, isMoney, price, trigger } = out
    const { id: symbol } = market
    const atOnce = isMadeUp(out)
    if (trigger) {
      const isLimit = type === 'limit' || atOnce
      return {
        ...act(
          STOPS,
          {
            accountId: account(key),
            symbol,
            clientOrderId: id,
            orderSide: side,
            orderType: isLimit ? 'limit' : 'market',
            timeInForce: type === 'limit' ? 'gtc' : 'ioc',
            stopPrice: trigger.price,
            ...(isLimit ? { orderPrice: price } : {}),
            ...(isMoney ? { orderValue: size } : { orderSize: size }),
          },
          () => ({ id }),
        ),
        needsApp: true,
      }
    }
    const how = atOnce ? 'ioc' : out.postOnly ? 'limit-maker' : type
    return act(
      '/v1/order/orders/place',
      {
        'account-id': String(account(key)),
        symbol,
        type: `${side}-${how}`,
        amount: size,
        ...(price === null ? {} : { price }),
        source: 'spot-api',
        'client-order-id': id,
      },
      (number) => ({ id: String(number) }),
    )
  },

  cancel: (_, id) => [
    ...(isNumber(id)
      ? [act(`/v1/order/orders/${id}/submitcancel`, {}, () => {})]
      : []),
    {
      ...act(`${STOPS}/cancellation`, { clientOrderIds: [id] }, () => {}),
      needsApp: true,
    },
  ],
  order: (_, which) => {
    const read = (raw: HtxOrder | null) => (raw ? order(raw) : null)
    if ('ownId' in which) {
      const { ownId } = which
      return [
        signed(
          '/v1/order/orders/getClientOrder',
          { clientOrderId: ownId },
          read,
        ),
        stop(ownId),
      ]
    }
    const { id } = which
    return isNumber(id)
      ? [signed(`/v1/order/orders/${id}`, {}, read), stop(id)]
      : [stop(id)]
  },
  forgets: 'later',

  openOrders: (key) => {
    const all = stops({
      ...signed(
        `${STOPS}/opening`,
        { accountId: account(key), limit: MOST },
        (found: Array<HtxWaiting> | null) => found ?? [],
      ),
      needsApp: { answers: { data: [] } },
    })
    const about = { 'account-id': account(key), size: MOST }
    const path = '/v1/order/openOrders'
    const open: Ask<Array<HtxOrder>> = {
      ...signed(path, about, () => []),
      read: (pages) => pages.flatMap(({ data }: any) => data),
      next: ({ data }) => {
        const last = data.at(-1)
        if (data.length < MOST || !last) return null
        const more = { ...about, from: String(last.id), direct: 'next' }
        return get(path, more, () => null).to
      },
    }
    return {
      asks: [...all.asks, open],
      more: ([waits]) => all.more?.([waits]) ?? [],
      read: ([waits, orders, ...prices]: [
        Array<HtxWaiting>,
        Array<HtxOrder>,
        ...Array<LastPrice>,
      ]) => [...all.read([waits, ...prices]), ...orders.map(order)],
    }
  },
  // The last two days, and none that waited until somebody cancelled it: those
  // it only tells of one market at a time.
  pastOrders: (key) => ({
    asks: [
      signed('/v1/order/history', { size: 1_000 }, (all: Array<HtxOrder>) =>
        all
          .filter((raw) => String(raw['account-id']) === key.accountId)
          .map(order),
      ),
    ],
    read: ([all]: [Array<OrderNews>]) => all,
  }),
  fills: () =>
    signed('/v1/order/matchresults', { size: MOST }, (all: Array<HtxTraded>) =>
      all.filter(({ source }) => isOurs(source)).map(fill),
    ),
  watch: () =>
    [ON_ORDERS, ON_TRADES].map((name) => ({
      name,
      ask: name,
      socket: 'account',
    })),

  balances: (key) => ({
    asks: [
      signed(
        `/v1/account/accounts/${account(key)}/balance`,
        {},
        ({ list }: { list: Array<HtxMoney> }) => list,
      ),
    ],
    read: ([list]: [Array<HtxMoney>]) => {
      const found = new Map<string, Balance>()
      for (const { currency: name, type, balance } of list) {
        if (above0(balance) === null) continue
        if (type !== 'trade' && type !== 'frozen') continue
        const currency = name.toUpperCase()
        const { total, available } = found.get(name) ?? {
          total: '0',
          available: '0',
        }
        found.set(name, {
          currency,
          total: writeDecimal(plus(decimal(total), decimal(balance))),
          available: type === 'trade' ? plain(balance) : available,
        })
      }
      return [...found.values()]
    },
  }),
}

/** What is free is one row, and what orders have set aside another. */
type HtxMoney = { currency: string; type: string; balance: string }
