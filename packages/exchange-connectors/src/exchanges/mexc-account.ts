// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders for coins at MEXC.
 *
 * What is not obvious about it:
 * - What happens to an account is told at an address that is handed out for it.
 *   It is good for an hour, and every question for one gets another. An account
 *   may have 60, so ours is kept, also over a connection that broke.
 * - It takes no stop and no target from a program. Those that somebody placed on
 *   its site are told as "STOP_MARKET_ORDER", both of them.
 * - A market order buys for so much money and sells so many coins. What becomes
 *   of one that buys so many coins its manual does not say. So that one goes as
 *   a limit order that takes what is there, and so does every market order on
 *   the pairs that take none.
 * - A limit order may only be so far from the last price, on some pairs half a
 *   percent.
 * - The answer to an order is its number and nothing of what it filled.
 * - Orders that are over are told of one market at a time, for seven days.
 * - What a trade cost is told next to the trade, and may be in MX.
 * - It has nowhere to practise. It looks an order over when asked, which is what
 *   an order on paper is here.
 */

import { compare, decimal, divide, plus, writeDecimal } from '../core/decimal'
import { SPAN_MS } from '../format'
import {
  ENVELOPE,
  above0,
  act,
  coinOf,
  own,
  ownId,
  ownOf,
  plain,
  signed,
  socket,
} from './mexc-shared'
import type { Packed } from '../core/protobuf'
import type {
  AccountFile,
  Fill,
  News,
  OrderNews,
  OrderOut,
  OrderShape,
  Placed,
  SocketAddress,
  Topic,
} from '../format'
import type { OrderState, Side } from '../types'

type MexcOrder = {
  symbol: string
  orderId: string
  clientOrderId: string | null
  price: string | null
  /** Its manual writes some of these in two ways. */
  origQty?: string | null
  Qty?: string | null
  executedQty: string | null
  cummulativeQuoteQty?: string | null
  cumulativeQuoteQty?: string | null
  status: string
  type: string
  side: 'BUY' | 'SELL'
  stopPrice: string | null
  time: number
  updateTime: number | null
}

/** How many places the price of an order that filled in parts gets. */
const PLACES = 12
/** A stop and a target have the same name there. */
const WAITS = 'STOP_MARKET_ORDER'
/** Our market orders go as these too, and nobody else has a word for them. */
const AT_ONCE = 'IMMEDIATE_OR_CANCEL'

const STATES: Record<string, OrderState> = {
  FILLED: 'filled',
  CANCELED: 'cancelled',
  // Some of it was filled, and the rest is not coming any more.
  PARTIALLY_CANCELED: 'cancelled',
}

/**
 * How much of it there is, and how far it came. One for so much money has no size
 * in coins until it is over, and what is left of the money then buys nothing.
 */
function howFar(
  state: OrderState,
  size: string | null | undefined,
  filled: string,
  isMoney: boolean,
): Pick<OrderNews, 'size' | 'filled' | 'state'> {
  if (!isMoney) return { size: plain(size || '0'), filled, state }
  if (state === 'open') return { size: undefined, filled, state }
  return { size: filled, filled, state: above0(filled) ? 'filled' : state }
}

function listed(raw: MexcOrder): OrderNews {
  const { type } = raw
  const isMarket = type === 'MARKET' || type === WAITS || type === AT_ONCE
  const filled = plain(raw.executedQty ?? '0')
  const worth = raw.cummulativeQuoteQty ?? raw.cumulativeQuoteQty
  const trigger = above0(raw.stopPrice)
  return {
    id: raw.orderId,
    marketId: raw.symbol,
    ownId: raw.clientOrderId || undefined,
    side: raw.side === 'BUY' ? 'buy' : 'sell',
    type: isMarket ? 'market' : 'limit',
    price: isMarket || !above0(raw.price) ? null : plain(raw.price ?? '0'),
    trigger:
      type === WAITS && trigger !== null
        ? { kind: 'stop', price: plain(raw.stopPrice ?? '0') }
        : null,
    ...howFar(
      STATES[raw.status] ?? 'open',
      raw.origQty ?? raw.Qty,
      filled,
      type === 'MARKET' && raw.side === 'BUY',
    ),
    averagePrice:
      above0(filled) && above0(worth)
        ? writeDecimal(divide(decimal(worth ?? '0'), decimal(filled), PLACES))
        : null,
    createdAt: raw.time,
    updatedAt: raw.updateTime ?? raw.time,
  }
}

// The account's socket

const PRIVATE = 'spot@private.'
const topic = (kind: string): Topic => {
  const name = `${PRIVATE}${kind}.v3.api.pb`
  return { name, ask: name, socket: 'account' }
}

const sideOf = (said: number): Side => (said === 1 ? 'buy' : 'sell')

const NOW = 3
const MARKET = 5
const STOP = 100
const STATE_OF: Record<number, OrderState> = {
  2: 'filled',
  4: 'cancelled',
  5: 'cancelled',
}

function told(raw: Packed, marketId: string, updatedAt: number): OrderNews {
  const kind = raw.number(7)
  const isMarket = kind === MARKET || kind === STOP || kind === NOW
  const [price, average, trigger] = [3, 6, 19].map((field) =>
    above0(raw.text(field)) ? plain(raw.text(field)) : null,
  )
  const id = raw.text(1)
  const side = sideOf(raw.number(8))
  return {
    // Its manual has an example with one number only, and that is the order's.
    id: id || raw.text(2),
    marketId,
    ownId: (id && raw.text(2)) || undefined,
    side,
    type: isMarket ? 'market' : 'limit',
    price: isMarket ? null : price,
    trigger: kind === STOP && trigger ? { kind: 'stop', price: trigger } : null,
    ...howFar(
      STATE_OF[raw.number(15)] ?? 'open',
      raw.text(4),
      plain(raw.text(13) || '0'),
      kind === MARKET && side === 'buy',
    ),
    averagePrice: average,
    createdAt: raw.number(16) || updatedAt,
    updatedAt,
  }
}

const fill = (raw: Packed, marketId: string): Fill => ({
  id: raw.text(7),
  orderId: raw.text(9),
  ownId: raw.text(8) || null,
  marketId,
  side: sideOf(raw.number(4)),
  price: raw.text(1),
  size: raw.text(2),
  fee: raw.text(11)
    ? { amount: plain(raw.text(10) || '0'), currency: coinOf(raw.text(11)) }
    : null,
  ts: raw.number(12),
})

function news(message: Packed, on: string): News | null {
  const marketId = message.text(ENVELOPE.symbol)
  const at = message.number(ENVELOPE.sentAt) || Date.now()
  const order = message.one(ENVELOPE.order)
  if (order) return { on, orders: [told(order, marketId, at)] }
  const deal = message.one(ENVELOPE.deal)
  return deal && { on, fills: [fill(deal, marketId)] }
}

const LISTEN = '/userDataStream'

export const mexcAccountSocket = socket(
  () =>
    act(
      'POST',
      LISTEN,
      {},
      ({ listenKey }: { listenKey: string }): SocketAddress => ({
        url: `wss://wbs-api.mexc.com/ws?listenKey=${listenKey}`,
        againEveryMs: 30 * 60_000,
        keep: act('PUT', LISTEN, { listenKey }, () => null),
      }),
    ),
  news,
)

// Orders

const ORDER = '/order'

/** It has no market order for this one, so a limit that fills at once does it. */
const isMadeUp = ({
  market,
  side,
  type,
  isMoney,
}: Pick<OrderShape, 'market' | 'side' | 'type' | 'isMoney'>): boolean =>
  type === 'market' &&
  (!!ownOf(market).onlyLimit || (side === 'buy' && !isMoney))

const typeOf = (out: OrderOut): string => {
  if (isMadeUp(out)) return AT_ONCE
  if (out.type === 'market') return 'MARKET'
  return out.postOnly ? 'LIMIT_MAKER' : 'LIMIT'
}

const describe = (out: OrderOut) => ({
  symbol: out.market.id,
  side: out.side.toUpperCase(),
  type: typeOf(out),
  [out.isMoney ? 'quoteOrderQty' : 'quantity']: out.size,
  price: out.price ?? undefined,
  newClientOrderId: out.id,
})

/** As far as anybody would want, and well inside of what it takes. */
const FAR = 0.05
const farOf = (band: number): number => Math.min(FAR, band * 0.8)

type MexcMoney = { asset: string; free: string; locked: string }

const WEEK_MS = 7 * SPAN_MS['1d']

export const mexcAccount: AccountFile = {
  keyFields: ['apiKey', 'secret'],
  sign: signed,
  checkKey: ({ apiKey }) =>
    own(
      '/apiKeyInfo',
      { accessKey: apiKey },
      1,
      ({ permissions }: { permissions: string }) =>
        permissions.split(',').includes('SPOT_DEAL_WRITE')
          ? null
          : 'This key may not place orders. Orders for spot are something to tick when a key is made at MEXC',
    ),

  ownId,
  noTriggers: true,
  worstPrice: {
    market: (market) => farOf(ownOf(market).band),
    trigger: FAR,
    for: isMadeUp,
  },
  takesMoney: ({ market, side, type }) =>
    type === 'market' && side === 'buy' && !ownOf(market).onlyLimit,

  place: (out) =>
    act(
      'POST',
      ORDER,
      describe(out),
      ({ orderId }: { orderId: string }): Placed => ({ id: String(orderId) }),
    ),
  tryOut: (out) => act('POST', `${ORDER}/test`, describe(out), () => {}),
  cancel: ({ id: symbol }, orderId) => [
    act('DELETE', ORDER, { symbol, orderId }, () => {}),
  ],
  order: ({ id: symbol }, which) => [
    own(
      ORDER,
      {
        symbol,
        ...('id' in which
          ? { orderId: which.id }
          : { origClientOrderId: which.ownId }),
      },
      2,
      listed,
    ),
  ],
  openOrders: () => ({
    asks: [own('/openOrders', {}, 3, (all) => all.map(listed))],
    read: ([all]: [Array<OrderNews>]) => all,
  }),
  pastOrdersOf: ({ id: symbol }) => ({
    asks: [
      own(
        '/allOrders',
        { symbol, startTime: Date.now() - WEEK_MS, limit: 100 },
        10,
        (all) => all.map(listed),
      ),
    ],
    read: ([all]: [Array<OrderNews>]) => all,
  }),
  watch: () => [topic('orders'), topic('deals')],

  balances: () => ({
    asks: [own('/account', {}, 10, (raw) => raw)],
    read: ([{ balances }]: [{ balances: Array<MexcMoney> }]) =>
      balances
        .map(({ asset, free, locked }) => ({
          currency: coinOf(asset),
          total: writeDecimal(plus(decimal(free), decimal(locked))),
          available: plain(free),
        }))
        .filter(({ total }) => compare(decimal(total), decimal(0)) > 0),
  }),
}
