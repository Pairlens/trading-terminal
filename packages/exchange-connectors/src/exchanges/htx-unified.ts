// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Unified accounts on HTX, for coins. Up to now these are its practice accounts
 * (Demo Trading) and nothing else: a real one still answers to its older
 * addresses only.
 *
 * What is not obvious about it:
 * - How an order for coins is filed depends on the mode of the account, which
 *   has to be asked for first.
 * - A purchase at market says whether its size is money or coins. One that waits
 *   for a trigger is always in money, so one of so many coins has a limit then.
 * - Orders with a trigger are on a list of their own, one for each kind, with
 *   numbers of their own. What they become says which it came from.
 * - A fee somebody paid is less than zero.
 */

import { decimal, minus, writeDecimal } from '../core/decimal'
import {
  above0,
  act,
  common,
  get,
  idOf,
  lettersOf,
  momentOf,
  newName,
  plain,
  signed,
} from './htx-shared'
import type { Fields } from './htx-shared'
import type { AccountFile, Ask, News, OrderNews, OrderShape } from '../format'
import type { Balance, Key, OrderState, Side, TriggerKind } from '../types'

type HtxOrder = {
  instId: string
  ordId: string
  clOrdId: string
  /** What it waited as, when a trigger brought it here. */
  algoId: string
  algoClOrdId: string
  source: string
  side: Side
  ordType: string
  px: string
  sz: string
  tgtCcy: string
  accFillSz: string
  avgPx: string
  fee?: string
  /** What its connection calls the same. */
  accFee?: string
  feeCcy: string
  state: string
  cancelSource: string
  cTime: string
  uTime: string
}
type HtxWaiting = {
  instId: string
  algoId: string
  algoClOrdId: string
  side: Side
  sz: string
  tgtCcy: string
  tpTrigPx: string
  tpOrdPx: string
  slTrigPx: string
  slOrdPx: string
  state: string
  /** What it became, once its price came. */
  ordList: Array<{ ordId: string }> | null
  /** Which of the two it was. */
  actualSide: string
  failCode: string
  cTime: string
  uTime: string
}

// Reading

const STATES: Record<string, OrderState | undefined> = {
  filled: 'filled',
  canceled: 'cancelled',
}

/** Came from one that waited for a price. */
const FROM_ONE = new Set(['tpsl', 'trigger'])

/** Why it ended, where nobody asked for that. */
const WHY: Record<string, string | undefined> = {
  '2': 'Cancelled by HTX',
  '3': 'The price had moved too far for it',
}

function order(raw: HtxOrder): OrderNews {
  const from = raw.algoId && FROM_ONE.has(raw.source) ? raw.algoId : null
  const isAtMarket = raw.ordType === 'market' || raw.ordType === 'ioc'
  const isMoney = raw.tgtCcy === 'quote_ccy' && raw.ordType === 'market'
  const filled = plain(raw.accFillSz)
  const hasTraded = above0(filled) !== null
  const state = STATES[raw.state] ?? 'open'
  const paid = raw.fee ?? raw.accFee
  return {
    id: from ?? raw.ordId,
    ownId: (from ? raw.algoClOrdId : raw.clOrdId) || undefined,
    ...(from ? { nowId: raw.ordId } : { trigger: null }),
    marketId: idOf(raw.instId),
    side: raw.side,
    type: isAtMarket ? 'market' : 'limit',
    price: isAtMarket ? null : plain(raw.px),
    // One in money has no size in coins until it has bought some.
    size: isMoney ? filled : plain(raw.sz),
    filled,
    averagePrice: above0(raw.avgPx) === null ? null : plain(raw.avgPx),
    fee:
      hasTraded && Number(paid) !== 0
        ? {
            amount: writeDecimal(minus(decimal(0), decimal(paid ?? 0))),
            currency: raw.feeCcy.toUpperCase(),
          }
        : null,
    // A crumb of the money is always left.
    state: state === 'cancelled' && isMoney && hasTraded ? 'filled' : state,
    why: WHY[raw.cancelSource] ?? null,
    createdAt: momentOf(raw.cTime),
    updatedAt: momentOf(raw.uTime),
  }
}

/** Where a price would be, for an order that takes any. */
const AT_MARKET = '-1'

function waitingState(raw: HtxWaiting): Partial<OrderNews> {
  switch (raw.state) {
    case 'canceled':
      return { state: 'cancelled' }
    case 'failed':
      return {
        state: 'refused',
        why: `Its price came and HTX could not place it (${raw.failCode})`,
      }
    case 'effective': {
      const nowId = raw.ordList?.[0]?.ordId
      return nowId ? { nowId } : { state: 'filled' }
    }
    default:
      return { state: 'open' }
  }
}

/** An order that waits for its price, or for the first of two. */
function waiting(raw: HtxWaiting): OrderNews {
  const half = (kind: TriggerKind, price: string, at: string) =>
    above0(price) === null
      ? []
      : [{ trigger: { kind, price: plain(price) }, at }]
  const halves = [
    ...half('stop', raw.slTrigPx, raw.slOrdPx),
    ...half('target', raw.tpTrigPx, raw.tpOrdPx),
  ]
  // Once one of them went off, that is what the order was.
  if (raw.actualSide === 'tp') halves.reverse()
  const [first, second] = halves
  const isAtMarket = !first || above0(first.at) === null
  return {
    id: raw.algoId,
    ownId: raw.algoClOrdId || undefined,
    marketId: idOf(raw.instId),
    side: raw.side,
    type: isAtMarket ? 'market' : 'limit',
    price: isAtMarket ? null : plain(first.at),
    trigger: first?.trigger ?? null,
    otherTrigger: second?.trigger ?? null,
    // One in money has no size in coins.
    size: isAtMarket && raw.side === 'buy' ? '0' : plain(raw.sz),
    createdAt: momentOf(raw.cTime),
    updatedAt: momentOf(raw.uTime || raw.cTime),
    ...waitingState(raw),
  }
}

/** Its other kinds wait for something else than a stop or a target price. */
const isStopOrTarget = ({ slTrigPx, tpTrigPx }: HtxWaiting): boolean =>
  above0(slTrigPx) !== null || above0(tpTrigPx) !== null

const ON_ORDERS = 'orders'
const ON_STOPS = 'orders-algo'

export const htxUnifiedNews = (
  { arg, data }: { arg: { channel: string }; data: Array<any> },
  on: string,
): Array<News> => [
  {
    on,
    orders:
      arg.channel === ON_STOPS
        ? data.filter(isStopOrTarget).map(waiting)
        : data.map(order),
  },
]

// Requests

const PAGE = 100

/** All of a list that comes a hundred at a time. */
const pages = <TRaw>(
  path: string,
  about: Fields,
  numberOf: (raw: TRaw) => string,
): Ask<Array<TRaw>> => {
  const wanted = { instType: 'SPOT', ...about, limit: PAGE }
  return {
    ...signed(path, wanted, () => []),
    read: (all) => all.flatMap(({ data }: any) => data),
    next: ({ data }) => {
      const last = data.at(-1)
      if (data.length < PAGE || !last) return null
      return get(path, { ...wanted, after: numberOf(last) }, () => null).to
    },
  }
}

/** One question for each kind of order that waits for a stop or a target. */
const ofEachKind = (path: string): Array<Ask<Array<HtxWaiting>>> =>
  ['conditional', 'oco'].map((algoOrdType) =>
    pages(path, { algoOrdType }, ({ algoId }: HtxWaiting) => algoId),
  )

const config = <T>(read: (raw: { acctLv: string; perm: string }) => T) =>
  signed('/api/v6/account/config', {}, ([raw]) => read(raw))

/** The mode for futures, in which coins are bought with what is there. */
const FOR_FUTURES = '11'

/** One that waits is only taken in money when it buys at market. */
const isMadeUp = ({
  type,
  side,
  isMoney,
  hasTrigger,
}: Pick<OrderShape, 'type' | 'side' | 'isMoney' | 'hasTrigger'>): boolean =>
  hasTrigger && type === 'market' && side === 'buy' && !isMoney

/** Farther than this from the price no order of ours goes. It takes 10%. */
const FAR = 0.05

export const htxUnified: AccountFile = {
  ...common,
  about: [
    () =>
      config(({ acctLv }): Key => ({
        tdMode: acctLv === FOR_FUTURES ? 'cash' : 'cross',
      })),
  ],
  checkKey: () =>
    config(({ perm }) =>
      perm.includes('trade')
        ? null
        : 'This key may only look. Trading needs the permission "Trade"',
    ),

  ownId: (id) => lettersOf(id, /^[0-9a-z]+$/i, 32),
  worstPrice: { market: FAR, trigger: FAR, for: isMadeUp },
  // One that waits is only taken in money when it buys.
  takesMoney: ({ type, side, hasTrigger }) =>
    type === 'market' && (!hasTrigger || side === 'buy'),

  place: (out, { tdMode }) => {
    const { id, market, side, type, size, isMoney, price, trigger } = out
    const isMarket = type === 'market'
    const about = {
      instId: newName(market),
      tdMode,
      side,
      sz: size,
      // Said every time, because a buy and a sale start out differently.
      ...(isMarket && !(trigger && price !== null)
        ? { tgtCcy: isMoney ? 'quote_ccy' : 'base_ccy' }
        : {}),
    }
    if (trigger) {
      const then = price ?? AT_MARKET
      return act(
        '/api/v6/algo/order',
        {
          ...about,
          algoOrdType: 'conditional',
          algoClOrdId: id,
          ...(trigger.kind === 'stop'
            ? { slTrigPx: trigger.price, slOrdPx: then }
            : { tpTrigPx: trigger.price, tpOrdPx: then }),
        },
        ([{ algoId }]) => ({ id: algoId }),
      )
    }
    return act(
      '/api/v6/trade/order',
      {
        ...about,
        ordType: isMarket ? 'market' : out.postOnly ? 'post_only' : 'limit',
        clOrdId: id,
        ...(isMarket ? {} : { px: price }),
      },
      ([{ ordId }]) => ({ id: ordId }),
    )
  },
  cancel: (market, id) => {
    const instId = newName(market)
    return [
      act('/api/v6/trade/order', { instId, ordId: id }, () => {}, 'DELETE'),
      act('/api/v6/algo/orders', [{ instId, algoId: id }], () => {}, 'DELETE'),
    ]
  },
  order: (market, which) => {
    const [plainly, waitingFor] =
      'id' in which
        ? [{ ordId: which.id }, { algoId: which.id }]
        : [{ clOrdId: which.ownId }, { algoClOrdId: which.ownId }]
    return [
      signed(
        '/api/v6/trade/order',
        { instId: newName(market), ...plainly },
        ([raw]: Array<HtxOrder>) => (raw ? order(raw) : null),
      ),
      signed('/api/v6/algo/order', waitingFor, ([raw]: Array<HtxWaiting>) =>
        raw ? waiting(raw) : null,
      ),
    ]
  },
  forgets: 'later',

  openOrders: () => ({
    asks: [
      pages('/api/v6/trade/orders-pending', {}, ({ ordId }: HtxOrder) => ordId),
      ...ofEachKind('/api/v6/algo/orders-pending'),
    ],
    read: ([open, ...waits]: [
      Array<HtxOrder>,
      ...Array<Array<HtxWaiting>>,
    ]) => [...open.map(order), ...waits.flat().map(waiting)],
  }),
  pastOrders: () => ({
    asks: [
      '/api/v6/trade/orders-history?instType=SPOT',
      '/api/v6/algo/orders-history?instType=SPOT&algoOrdType=conditional',
    ].map((path) => signed(path, {}, (all) => all)),
    read: ([all, waits]: [Array<HtxOrder>, Array<HtxWaiting>]) => [
      ...all.map(order),
      // One that went off is told by what it became.
      ...waits.filter(({ state }) => state !== 'effective').map(waiting),
    ],
  }),
  watch: () =>
    [ON_ORDERS, ON_STOPS].map((channel) => ({
      name: channel,
      ask: { channel, instType: 'ANY' },
      socket: 'unified',
    })),

  balances: () => ({
    asks: [
      signed('/api/v6/account/balance', {}, ([all]) => all?.details ?? []),
    ],
    read: ([details]: [Array<HtxMoney>]) =>
      details
        .filter(({ eq }) => above0(eq) !== null)
        .map(({ ccy, eq, availBal, availEq }): Balance => ({
          currency: ccy.toUpperCase(),
          total: plain(eq),
          // What its profits allow for on top, where it has futures.
          available: plain(availEq || availBal),
        })),
  }),
}

type HtxMoney = { ccy: string; eq: string; availBal: string; availEq: string }
