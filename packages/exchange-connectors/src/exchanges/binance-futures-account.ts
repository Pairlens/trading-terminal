// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts, positions and orders on Binance Futures.
 *
 * What is not obvious about it:
 * - The address of the account's socket is handed out, and ends after an hour
 *   unless it is asked for again.
 * - An order with a trigger waits on a list of its own, with a number of its
 *   own. When the price comes Binance places an ordinary order with another
 *   number. The message about that one does not say where it came from, only
 *   the one about the order that waited does, and it may come second.
 * - Such an order needs no money until its trigger goes off, so it can be
 *   refused as late as that.
 * - An account can hold a long and a short of the same contract, when somebody
 *   chose so on Binance. Every order then has to name its side. We take
 *   accounts with one position a contract.
 * - The leverage of a position is not said with it any more. It is what the
 *   position is worth over what is set aside for it.
 */

import {
  above0,
  act,
  own,
  ownId,
  pingFrame,
  plain,
  priceOrNull,
  sideOf,
  signed,
  stateOf,
  whoAsks,
} from './binance-shared'
import type {
  AccountFile,
  Fill,
  News,
  OrderNews,
  PositionNews,
  SocketAddress,
  SocketRule,
} from '../format'
import type { OrderState, Trigger } from '../types'

type Side = 'BUY' | 'SELL'
type BinanceOrder = {
  symbol: string
  orderId: number | string
  clientOrderId: string
  price: string
  avgPrice: string
  origQty: string
  executedQty: string
  status: string
  type: string
  side: Side
  reduceOnly: boolean
  closePosition: boolean
  time?: number
  updateTime: number
}
/** One that waits for its trigger, or did. */
type BinanceWaiting = {
  symbol: string
  algoId: number | string
  clientAlgoId: string
  orderType: string
  side: Side
  quantity: string
  price: string
  triggerPrice: string
  algoStatus: string
  /** What it became. */
  actualOrderId?: string
  actualPrice?: string
  actualQty?: string
  reduceOnly: boolean
  closePosition: boolean
  createTime: number
  updateTime: number
}
type BinanceOrderNews = {
  s: string
  c: string
  S: Side
  o: string
  q: string
  p: string
  ap: string
  x: string
  X: string
  i: number | string
  l: string
  z: string
  L: string
  N?: string
  n?: string
  T: number
  t: number | string
  R: boolean
  cp: boolean
}
type BinanceWaitingNews = {
  s: string
  caid: string
  aid: number | string
  o: string
  S: Side
  q: string
  X: string
  ai?: string
  ap?: string
  aq?: string
  tp: string
  p: string
  R: boolean
  cp: boolean
  rm?: string
}
type BinancePosition = {
  symbol: string
  positionAmt: string
  entryPrice: string
  markPrice: string
  unRealizedProfit: string
  liquidationPrice: string
  isolatedMargin: string
  notional: string
  positionInitialMargin: string
  maintMargin: string
}
type BinanceMoney = {
  asset: string
  marginBalance: string
  availableBalance: string
}
type BinanceSetting = { symbol: string; marginType: string; leverage: number }

const LIMITS = new Set(['LIMIT', 'STOP', 'TAKE_PROFIT'])

/** What both ways of telling an ordinary order have in common. */
function order(
  raw: Omit<BinanceOrder, 'time' | 'updateTime' | 'clientOrderId'>,
): OrderNews {
  const isLimit = LIMITS.has(raw.type)
  return {
    id: String(raw.orderId),
    marketId: raw.symbol,
    side: sideOf(raw.side),
    type: isLimit ? 'limit' : 'market',
    price: isLimit ? priceOrNull(raw.price) : null,
    trigger: null,
    size: plain(raw.origQty),
    filled: plain(raw.executedQty),
    averagePrice: priceOrNull(raw.avgPrice),
    reduceOnly: raw.reduceOnly,
    wholePosition: raw.closePosition,
    state: stateOf(raw.status),
  }
}

const listed = (raw: BinanceOrder): OrderNews => ({
  ...order(raw),
  ownId: raw.clientOrderId || undefined,
  createdAt: raw.time ?? raw.updateTime,
  updatedAt: raw.updateTime,
})

const told = (raw: BinanceOrderNews): OrderNews => ({
  ...order({
    symbol: raw.s,
    orderId: raw.i,
    price: raw.p,
    avgPrice: raw.ap,
    origQty: raw.q,
    executedQty: raw.z,
    status: raw.X,
    type: raw.o,
    side: raw.S,
    reduceOnly: raw.R,
    closePosition: raw.cp,
  }),
  ownId: raw.c || undefined,
  updatedAt: raw.T,
})

const fill = (raw: BinanceOrderNews): Fill => ({
  id: String(raw.t),
  orderId: String(raw.i),
  ownId: null,
  marketId: raw.s,
  side: sideOf(raw.S),
  price: raw.L,
  size: raw.l,
  fee: raw.n && raw.N ? { amount: plain(raw.n), currency: raw.N } : null,
  ts: raw.T,
})

/**
 * What became of one that waited. Once there is an ordinary order, that one
 * knows, unless this says how much of it filled.
 */
function stateOfWaiting(raw: BinanceWaiting): OrderState | undefined {
  if (raw.algoStatus === 'FINISHED' && raw.actualQty !== undefined) {
    const isFull = Number(raw.actualQty) >= Number(raw.quantity)
    return isFull && Number(raw.actualQty) > 0 ? 'filled' : 'cancelled'
  }
  return raw.actualOrderId ? undefined : stateOf(raw.algoStatus)
}

function triggerOf({ orderType, triggerPrice }: BinanceWaiting): Trigger {
  return {
    kind: orderType.startsWith('TAKE_PROFIT') ? 'target' : 'stop',
    price: plain(triggerPrice),
  }
}

function waiting(raw: BinanceWaiting): OrderNews {
  const isLimit = LIMITS.has(raw.orderType)
  const nowId = raw.actualOrderId
  const state = stateOfWaiting(raw)
  return {
    id: String(raw.algoId),
    ownId: raw.clientAlgoId || undefined,
    marketId: raw.symbol,
    side: sideOf(raw.side),
    type: isLimit ? 'limit' : 'market',
    price: isLimit ? priceOrNull(raw.price) : null,
    trigger: triggerOf(raw),
    // One that closes the whole position has none.
    size: plain(raw.quantity || '0'),
    ...(raw.actualQty ? { filled: plain(raw.actualQty) } : {}),
    ...(raw.actualPrice ? { averagePrice: priceOrNull(raw.actualPrice) } : {}),
    reduceOnly: raw.reduceOnly || raw.closePosition,
    wholePosition: raw.closePosition,
    ...(nowId ? { nowId: String(nowId) } : {}),
    ...(state ? { state } : {}),
    createdAt: raw.createTime,
    updatedAt: raw.updateTime,
  }
}

function toldWaiting(raw: BinanceWaitingNews, at: number): OrderNews {
  const { createdAt: _, ...news } = waiting({
    symbol: raw.s,
    algoId: raw.aid,
    clientAlgoId: raw.caid,
    orderType: raw.o,
    side: raw.S,
    quantity: raw.q,
    price: raw.p,
    triggerPrice: raw.tp,
    algoStatus: raw.X,
    // "0" and nothing at all both say that there is none yet.
    actualOrderId: Number(raw.ai) > 0 ? raw.ai : undefined,
    actualPrice: raw.ap,
    actualQty: raw.aq,
    reduceOnly: raw.R,
    closePosition: raw.cp,
    createTime: at,
    updateTime: at,
  })
  return { ...news, ...(raw.rm ? { why: raw.rm } : {}) }
}

// The account's socket

const ACCOUNT = 'account'
const JOINED = 3
const PING = 4
const LISTEN = '/fapi/v1/listenKey'

type BinanceEvent = { e?: string; T: number; E: number; o: object; id?: number }

export const futuresAccountSocket: SocketRule = {
  url: ({ paper }) => ({
    to: LISTEN,
    method: 'POST',
    signed: true,
    read: ({ listenKey }: { listenKey: string }): SocketAddress => ({
      url: `wss://${paper ? 'demo-' : ''}fstream.binance.com/private/ws/${listenKey}`,
      // It is good for an hour, and asking gives the same one another hour.
      againEveryMs: 30 * 60_000,
    }),
  }),
  ping: { everyMs: 20_000, frame: () => pingFrame(PING) },
  // Whoever has the address is listening. The answer to this says that it works.
  join: () => [pingFrame(JOINED)],
  leave: () => [],
  read: ({ id, e, T, E, o }: BinanceEvent): Array<News> => {
    if (id === PING) return ['pong']
    if (id === JOINED) return [{ on: ACCOUNT, joined: true }]
    switch (e) {
      case 'ORDER_TRADE_UPDATE': {
        const news = o as BinanceOrderNews
        const isTrade = Number(news.l) > 0 && Number(news.t) > 0
        return [
          {
            on: ACCOUNT,
            orders: [told(news)],
            ...(isTrade ? { fills: [fill(news)] } : {}),
          },
        ]
      }
      case 'ALGO_UPDATE': {
        const orders = [toldWaiting(o as BinanceWaitingNews, T ?? E)]
        return [{ on: ACCOUNT, orders }]
      }
      case 'listenKeyExpired':
      case 'serverShutdown':
        return [{ lost: 'Binance ended this connection' }]
      default:
        return []
    }
  },
}

// Orders

const ORDER = '/fapi/v1/order'
const WAITING = '/fapi/v1/algoOrder'

const TYPES = {
  stop: { market: 'STOP_MARKET', limit: 'STOP' },
  target: { market: 'TAKE_PROFIT_MARKET', limit: 'TAKE_PROFIT' },
} as const

function position(raw: BinancePosition): Array<PositionNews> {
  const size = Number(raw.positionAmt)
  if (size === 0) return []
  const worth = Math.abs(Number(raw.notional))
  const setAside = Number(raw.positionInitialMargin)
  const isolated = Number(raw.isolatedMargin) !== 0
  return [
    {
      marketId: raw.symbol,
      side: size > 0 ? 'long' : 'short',
      size: Math.abs(size),
      entry: above0(raw.entryPrice),
      mark: above0(raw.markPrice),
      liquidation: above0(raw.liquidationPrice),
      // Always a whole number there.
      leverage: setAside > 0 ? Math.max(1, Math.round(worth / setAside)) : null,
      isolated,
      profit: Number(raw.unRealizedProfit),
      worth,
      margin: isolated ? Number(raw.isolatedMargin) : setAside,
      maintenance: Number(raw.maintMargin),
    },
  ]
}

const ISOLATED = 'ISOLATED'

export const binanceFuturesAccount: AccountFile = {
  keyFields: ['apiKey', 'secret'],
  sign: (ask, key, at) =>
    // Asking where to listen takes no signature, only a key.
    ask.to === LISTEN
      ? { to: LISTEN, headers: whoAsks(key) }
      : signed(ask, key, at),
  needsApp: () => 'its accounts',
  ownId,
  linksLater: true,

  place: (out) => {
    const { trigger, type } = out
    const isLimit = type === 'limit'
    const both = {
      symbol: out.market.id,
      side: out.side.toUpperCase(),
      quantity: out.size,
      price: isLimit && out.price !== null ? out.price : undefined,
      timeInForce: isLimit ? (out.postOnly ? 'GTX' : 'GTC') : undefined,
      reduceOnly: out.reduceOnly || undefined,
    }
    if (trigger) {
      return act(
        'POST',
        WAITING,
        {
          ...both,
          algoType: 'CONDITIONAL',
          type: TYPES[trigger.kind][type],
          triggerPrice: trigger.price,
          clientAlgoId: out.id,
        },
        ({ algoId }: BinanceWaiting) => ({ id: String(algoId) }),
      )
    }
    return act(
      'POST',
      ORDER,
      {
        ...both,
        type: type.toUpperCase(),
        newClientOrderId: out.id,
        newOrderRespType: 'RESULT',
      },
      (raw: BinanceOrder) => {
        const averagePrice = priceOrNull(raw.avgPrice)
        return {
          id: String(raw.orderId),
          filled: plain(raw.executedQty),
          ...(averagePrice ? { averagePrice } : {}),
        }
      },
    )
  },
  cancel: ({ id: symbol }, id) => [
    act('DELETE', ORDER, { symbol, orderId: id }, () => {}),
    act('DELETE', WAITING, { symbol, algoId: id }, () => {}),
  ],
  order: ({ id: symbol }, which) => {
    const [plainly, waits] =
      'id' in which
        ? [{ orderId: which.id }, { algoId: which.id }]
        : [{ origClientOrderId: which.ownId }, { clientAlgoId: which.ownId }]
    return [
      own(ORDER, { symbol, ...plainly }, 1, listed),
      own(WAITING, { symbol, ...waits }, 1, waiting),
    ]
  },
  openOrders: () => ({
    asks: [
      own('/fapi/v1/openOrders', {}, 40, (all) => all.map(listed)),
      own('/fapi/v1/openAlgoOrders', {}, 40, (all) => all.map(waiting)),
    ],
    read: (all: Array<Array<OrderNews>>) => all.flat(),
  }),
  pastOrdersOf: ({ id: symbol }) => ({
    asks: [
      own('/fapi/v1/allOrders', { symbol, limit: 100 }, 5, (all) =>
        all.map(listed),
      ),
      own('/fapi/v1/allAlgoOrders', { symbol, limit: 100 }, 5, (all) =>
        all.map(waiting),
      ),
    ],
    read: (all: Array<Array<OrderNews>>) => all.flat(),
  }),
  watch: () => [{ name: ACCOUNT, ask: null, socket: 'private' }],

  balances: () => ({
    asks: [own('/fapi/v3/account', {}, 5, (raw) => raw)],
    read: ([{ assets }]: [{ assets: Array<BinanceMoney> }]) =>
      assets
        .filter(({ marginBalance }) => Number(marginBalance) !== 0)
        .map(({ asset, marginBalance, availableBalance }) => ({
          currency: asset,
          total: plain(marginBalance),
          available: plain(availableBalance),
        })),
  }),
  positions: () =>
    own('/fapi/v3/positionRisk', {}, 5, (all: Array<BinancePosition>) =>
      all.flatMap(position),
    ),
  leverage: ({ id: symbol }) =>
    own(
      '/fapi/v1/symbolConfig',
      { symbol },
      5,
      ([{ leverage, marginType }]: [BinanceSetting]) => ({
        times: leverage,
        isolated: marginType === ISOLATED,
      }),
    ),
  // Whether it is isolated is a setting of its own, and saying what it is
  // already is an error.
  setLeverage: ({ id: symbol }, { times, isolated }, now) => [
    ...(now?.isolated === isolated
      ? []
      : [
          act(
            'POST',
            '/fapi/v1/marginType',
            { symbol, marginType: isolated ? ISOLATED : 'CROSSED' },
            () => {},
          ),
        ]),
    act('POST', '/fapi/v1/leverage', { symbol, leverage: times }, () => {}),
  ],
}
