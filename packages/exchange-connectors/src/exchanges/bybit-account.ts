// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at ByBit, for coins and for futures.
 *
 * What is not obvious about it:
 * - One account holds the money for both, and one key opens both.
 * - "Yes" to an order only means that it arrived. Whether it stands is told on
 *   the account's socket a moment later, a refusal too.
 * - The size of a market order for coins is money when it buys, unless the
 *   order says otherwise. The oldest kind of account, "classic", does not read
 *   that: 1000 DOGE would be DOGE for 1000 USDT. So those are not taken here.
 *   ByBit upgrades them for free and opens no new ones.
 * - A stop loss or a take profit on coins sets the coins aside. Its other kind
 *   of order with a trigger does not.
 * - Only a limit order for coins takes a stop and a target along. For futures
 *   every order does, and they are for what it fills, not for the position.
 * - Orders that wait keep their number when their trigger goes off.
 * - An order that is over goes from the first list to the second, and there one
 *   that was cancelled has to be asked for by that word. After a day it is
 *   gone.
 * - Whether positions share the money of the account is a setting of the whole
 *   account.
 * - A list of futures wants to know which dollar they are settled in.
 */

import { compare, decimal, minus, plus, writeDecimal } from '../core/decimal'
import { digest, hex, hmacSha256 } from '../core/hmac'
import {
  PING,
  above0,
  get,
  isPong,
  pages,
  plain,
  sideOf,
  socketOf,
  spell,
} from './bybit-shared'
import type {
  AccountFile,
  Ask,
  News,
  OrderNews,
  OrderOut,
  PositionNews,
  Signature,
  SocketRule,
} from '../format'
import type { Balance, Key, OrderState, Trigger } from '../types'
import type { Category, Fields } from './bybit-shared'

type BybitOrder = {
  orderId: string
  orderLinkId: string
  symbol: string
  side: 'Buy' | 'Sell'
  orderType: 'Market' | 'Limit'
  price: string
  qty: string
  /** What `qty` is in, of a market order for coins. */
  marketUnit?: string
  orderStatus: string
  cancelType: string
  rejectReason: string
  avgPrice: string
  cumExecQty: string
  cumFeeDetail?: Record<string, string> | null
  stopOrderType: string
  triggerPrice: string
  triggerDirection: number
  /** What it cost when it was placed: one name for coins, one for the rest. */
  basePrice?: string
  lastPriceOnCreated?: string
  reduceOnly: boolean
  createdTime: string
  updatedTime: string
}
type BybitPosition = {
  symbol: string
  side: 'Buy' | 'Sell' | ''
  size: string
  avgPrice: string
  markPrice: string
  liqPrice: string
  leverage: string
  unrealisedPnl: string
  positionValue: string
  positionIM: string
  positionMM: string
}
type BybitMoney = {
  coin: string
  equity: string
  walletBalance: string
  locked: string
  bonus: string
  totalPositionIM: string
  totalOrderIM: string
}

// Orders

const STATES: Record<string, OrderState> = {
  Filled: 'filled',
  Cancelled: 'cancelled',
  PartiallyFilledCanceled: 'cancelled',
  Deactivated: 'cancelled',
  Rejected: 'refused',
}

const RISES = 1
const FALLS = 2

/** 1 for one that waits for a higher price, 2 for a lower one. */
function directionOf(raw: BybitOrder): number {
  if (raw.triggerDirection) return raw.triggerDirection
  const then = Number(raw.basePrice || raw.lastPriceOnCreated)
  if (!(then > 0)) return 0
  return Number(raw.triggerPrice) > then ? RISES : FALLS
}

function triggerOf(raw: BybitOrder): Trigger | null {
  const { stopOrderType: type, triggerPrice } = raw
  if (above0(triggerPrice) === null) return null
  const losing = raw.side === 'Sell' ? FALLS : RISES
  const isTarget =
    type.endsWith('TakeProfit') ||
    (!/^(Partial)?StopLoss$|^Trailing/.test(type) &&
      ![0, losing].includes(directionOf(raw)))
  return { kind: isTarget ? 'target' : 'stop', price: plain(triggerPrice) }
}

/** These are for whatever the position is by then. */
const WHOLE = new Set(['TakeProfit', 'StopLoss', 'TrailingStop'])

const NO_REASON = new Set(['', 'EC_NoError', 'UNKNOWN', 'CancelByUser'])

function feeOf({ cumFeeDetail }: BybitOrder): OrderNews['fee'] {
  const paid = Object.entries(cumFeeDetail ?? {}).filter(
    ([, amount]) => Number(amount) !== 0,
  )
  // Paid in two currencies it is not one amount.
  if (paid.length !== 1) return null
  const [[currency, amount]] = paid
  return { amount: plain(amount), currency }
}

function order(raw: BybitOrder, category: Category): OrderNews {
  const isMarket = raw.orderType === 'Market'
  const filled = plain(raw.cumExecQty || '0')
  const state = STATES[raw.orderStatus] ?? 'open'
  // Money is what a purchase is in when nobody says.
  const isMoney =
    category === 'spot' &&
    isMarket &&
    (raw.marketUnit || (raw.side === 'Buy' ? 'quoteCoin' : 'baseCoin')) ===
      'quoteCoin'
  return {
    id: raw.orderId,
    ownId: raw.orderLinkId || undefined,
    marketId: raw.symbol,
    side: sideOf(raw.side),
    type: isMarket ? 'market' : 'limit',
    price: isMarket ? null : plain(raw.price),
    trigger: triggerOf(raw),
    // One in money has no size in coins until it has bought some.
    size: isMoney ? filled : plain(raw.qty),
    filled,
    averagePrice: above0(raw.avgPrice) === null ? null : plain(raw.avgPrice),
    fee: feeOf(raw),
    reduceOnly: raw.reduceOnly,
    wholePosition: WHOLE.has(raw.stopOrderType),
    state,
    why:
      state === 'cancelled' || state === 'refused'
        ? ([raw.rejectReason, raw.cancelType].find(
            (word) => !NO_REASON.has(word),
          ) ?? null)
        : null,
    createdAt: Number(raw.createdTime),
    updatedAt: Number(raw.updatedTime),
  }
}

// The account's socket

export const accountSocket = (category: Category): SocketRule => ({
  url: socketOf(category, 'private'),
  ping: PING,
  signIn: (key, at) => {
    const until = at + 10_000
    const signature = hex(hmacSha256(key.secret, `GET/realtime${until}`))
    return JSON.stringify({ op: 'auth', args: [key.apiKey, until, signature] })
  },
  join: spell('subscribe'),
  leave: spell('unsubscribe'),
  read: (frame): Array<News> => {
    const { op, success, topic, req_id: on, ret_msg: said, data } = frame
    if (isPong(frame)) return ['pong']
    if (topic) {
      return [
        {
          on: topic,
          orders: data.map((raw: BybitOrder) => order(raw, category)),
        },
      ]
    }
    if (op === 'auth') return [success ? 'ready' : { denied: said }]
    if (op !== 'subscribe') return []
    return [success ? { on, joined: true } : { on, refused: said }]
  },
})

// Requests

/** How long after we sent it a request may still arrive. */
const LATE_MS = 5_000

function sign(
  { to, headers, body }: Ask<unknown>,
  key: Key,
  at: number,
): Signature {
  const said = body ?? to.split('?')[1] ?? ''
  return {
    to,
    body,
    headers: {
      ...headers,
      'X-BAPI-API-KEY': key.apiKey,
      'X-BAPI-TIMESTAMP': String(at),
      'X-BAPI-RECV-WINDOW': String(LATE_MS),
      'X-BAPI-SIGN': hex(
        hmacSha256(key.secret, `${at}${key.apiKey}${LATE_MS}${said}`),
      ),
    },
  }
}

const own = <T>(
  path: string,
  about: Fields,
  read: (result: any) => T,
): Ask<T> => ({ ...get(path, about, read), signed: true })

const ownPages = <T>(
  path: string,
  about: Fields & { limit: number },
  read: (all: Array<any>) => T,
): Ask<T> => ({ ...pages(path, about, read), signed: true })

/** Something that changes the account. */
const act = <T>(
  path: string,
  about: Record<string, unknown>,
  read: (result: any) => T,
): Ask<T> => ({
  to: `/v5${path}`,
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(about),
  read: ({ result }) => read(result),
  signed: true,
  urgent: true,
})

const DOLLARS = ['USDT', 'USDC']
/** Where an order for coins may be. Futures have one place for all of them. */
const PLACES = ['Order', 'tpslOrder', 'StopOrder']
const OVER = 'Cancelled,Rejected,Deactivated'

/** What is said of a trigger, and of what goes along with an order. */
function triggers(
  { side, trigger, exits }: OrderOut,
  category: Category,
): Record<string, unknown> {
  const isSpot = category === 'spot'
  const priceOf = (kind: Trigger['kind']) =>
    exits.find((each) => each.kind === kind)?.trigger
  const [target, stop] = [priceOf('target'), priceOf('stop')]
  return {
    ...(trigger
      ? {
          triggerPrice: trigger.price,
          triggerDirection:
            (trigger.kind === 'stop') === (side === 'sell') ? FALLS : RISES,
          ...(isSpot ? { orderFilter: 'tpslOrder' } : {}),
        }
      : {}),
    ...(target ? { takeProfit: target, tpOrderType: 'Market' } : {}),
    ...(stop ? { stopLoss: stop, slOrderType: 'Market' } : {}),
    // Of what this order fills. The position may be more, with exits of its own.
    ...(exits.length > 0 && !isSpot ? { tpslMode: 'Partial' } : {}),
  }
}

const position =
  (isolated: boolean) =>
  (raw: BybitPosition): PositionNews => {
    const size = Number(raw.size)
    const mark = above0(raw.markPrice)
    return {
      marketId: raw.symbol,
      side: raw.side === 'Buy' ? 'long' : 'short',
      size,
      entry: above0(raw.avgPrice),
      mark,
      liquidation: above0(raw.liqPrice),
      leverage: above0(raw.leverage),
      isolated,
      profit: Number(raw.unrealisedPnl),
      // Its own number is what the position was worth when it was opened.
      worth: mark === null ? above0(raw.positionValue) : size * mark,
      margin: above0(raw.positionIM),
      maintenance: above0(raw.positionMM),
    }
  }

const ZERO = decimal(0)
const smaller = (a: string, b: string) =>
  compare(decimal(a), decimal(b)) < 0 ? decimal(a) : decimal(b)

/**
 * What is left of one currency. A loss that is not cashed in yet is not there to
 * spend, and neither is a profit. What it lends out on the rest of the account
 * is between ByBit and its customer.
 */
function balance(raw: BybitMoney): Balance {
  const kept = [raw.locked, raw.bonus, raw.totalPositionIM, raw.totalOrderIM]
    .map((text) => decimal(text || '0'))
    .reduce(plus)
  const left = minus(smaller(raw.equity, raw.walletBalance), kept)
  return {
    currency: raw.coin,
    total: plain(raw.equity),
    available: writeDecimal(compare(left, ZERO) > 0 ? left : ZERO),
  }
}

const isolatedNow = own(
  '/account/info',
  {},
  ({ marginMode }: { marginMode: string }) => marginMode === 'ISOLATED_MARGIN',
)

export function bybitAccount(category: Category): AccountFile {
  const isSpot = category === 'spot'
  const topic = `order.${category}`
  const orders = (all: Array<BybitOrder>) =>
    all.map((raw) => order(raw, category))
  const flat = {
    read: (all: Array<Array<OrderNews>>) => all.flat(),
  }
  return {
    keyFields: ['apiKey', 'secret'],
    checkKey: () =>
      own('/user/query-api', {}, ({ uta }: { uta: number }) =>
        uta === 0
          ? 'This is a classic ByBit account, and only unified trading accounts work here. ByBit upgrades it for free'
          : null,
      ),
    checkFirst: ({ type }) => isSpot && type === 'market',
    sign,

    // 36 letters, digits, dashes and lines.
    ownId: (id) =>
      /^[\w-]{1,36}$/.test(id) ? id : hex(digest(id).slice(0, 16)),
    takesMoney: ({ type }) => isSpot && type === 'market',
    takesExits: ({ type }) => !isSpot || type === 'limit',

    place: (out) => {
      const isLimit = out.type === 'limit'
      return act(
        '/order/create',
        {
          category,
          symbol: out.market.id,
          side: out.side === 'buy' ? 'Buy' : 'Sell',
          orderType: isLimit ? 'Limit' : 'Market',
          qty: out.size,
          ...(isSpot && !isLimit
            ? { marketUnit: out.isMoney ? 'quoteCoin' : 'baseCoin' }
            : {}),
          ...(isLimit
            ? {
                price: out.price,
                timeInForce: out.postOnly ? 'PostOnly' : 'GTC',
              }
            : {}),
          ...(out.reduceOnly ? { reduceOnly: true } : {}),
          ...triggers(out, category),
          orderLinkId: out.id,
        },
        ({ orderId }: { orderId: string }) => ({ id: orderId }),
      )
    },
    cancel: ({ id: symbol }, orderId) =>
      (isSpot ? PLACES : [undefined]).map((orderFilter) =>
        act(
          '/order/cancel',
          { category, symbol, orderId, orderFilter },
          () => {},
        ),
      ),
    order: ({ id: symbol }, which) => {
      const about = {
        category,
        symbol,
        ...('id' in which
          ? { orderId: which.id }
          : { orderLinkId: which.ownId }),
      }
      const read = ({ list }: { list: Array<BybitOrder> }) =>
        orders(list).at(0) ?? null
      return [
        own('/order/realtime', about, read),
        own('/order/history', about, read),
        own('/order/history', { ...about, orderStatus: OVER }, read),
      ]
    },
    openOrders: () => ({
      asks: (isSpot ? [undefined] : DOLLARS).map((settleCoin) =>
        ownPages(
          '/order/realtime',
          { category, settleCoin, limit: 50 },
          orders,
        ),
      ),
      ...flat,
    }),
    pastOrders: () => ({
      asks: [undefined, OVER].map((orderStatus) =>
        own(
          '/order/history',
          { category, orderStatus, limit: 50 },
          ({ list }) => orders(list),
        ),
      ),
      ...flat,
    }),
    watch: () => [{ name: topic, ask: topic, socket: 'account' }],

    balances: () => ({
      asks: [
        own(
          '/account/wallet-balance',
          { accountType: 'UNIFIED' },
          ({ list }: { list: Array<{ coin: Array<BybitMoney> }> }) =>
            list
              .flatMap(({ coin }) => coin)
              .filter(({ equity }) => Number(equity) !== 0)
              .map(balance),
        ),
      ],
      read: ([all]: [Array<Balance>]) => all,
    }),
    ...(isSpot
      ? {}
      : {
          positions: () => ({
            asks: [
              isolatedNow,
              ...DOLLARS.map((settleCoin) =>
                ownPages(
                  '/position/list',
                  { category, settleCoin, limit: 200 },
                  (all: Array<BybitPosition>) =>
                    all.filter(({ size }) => Number(size) > 0),
                ),
              ),
            ],
            read: ([isolated, ...held]: [
              boolean,
              ...Array<Array<BybitPosition>>,
            ]) => held.flat().map(position(isolated)),
          }),
          isolatesAll: true,
          leverage: ({ id: symbol }) => ({
            asks: [
              isolatedNow,
              // Nothing is said where the whole account is margined as one, and
              // then ByBit refuses to change it, with its own words.
              own('/position/list', { category, symbol }, ({ list }) =>
                Number(list[0].leverage),
              ),
            ],
            read: ([isolated, times]: [boolean, number]) => ({
              times,
              isolated,
            }),
          }),
          setLeverage: ({ id: symbol }, { times }) => [
            act(
              '/position/set-leverage',
              {
                category,
                symbol,
                buyLeverage: String(times),
                sellLeverage: String(times),
              },
              () => {},
            ),
          ],
        }),
  }
}
