// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders on OKX.
 *
 * What is not obvious about it:
 * - A key is known at one of its three companies, and the others say that it
 *   does not exist. `region` is where the account was opened: a country, or
 *   `EEA`, `US` or `GLOBAL`.
 * - Only the global one lets a web page read what it answers to a key.
 * - Orders with a trigger are on a list of their own, with numbers of their own.
 *   When the price comes OKX places an ordinary order with a new number, and
 *   that one says which it came from.
 * - Sizes of a future are contracts. Those of a market order in spot are what
 *   `tgtCcy` says: without it a buy is in money and a sale in coins.
 * - A stop that goes along with an order is not taken with a market order whose
 *   size is in what somebody receives.
 * - A fee somebody paid is less than zero.
 * - The answer to a cancel says that the wish was heard. The order says whether
 *   it came true.
 */

import { decimal, divide, minus, writeDecimal } from '../core/decimal'
import { base64, digest, hmacSha256 } from '../core/hmac'
import type {
  AccountFile,
  Ask,
  News,
  OrderNews,
  PositionNews,
  Refusal,
  Where,
} from '../format'
import type {
  Balance,
  Key,
  MarketKind,
  OrderState,
  TriggerKind,
} from '../types'

type OkxOrder = {
  instId: string
  ordId: string
  clOrdId: string
  /** What it waited as, when a trigger brought it here. */
  algoId?: string
  algoClOrdId?: string
  source?: string
  side: 'buy' | 'sell'
  ordType: string
  px: string
  sz: string
  tgtCcy: string
  accFillSz: string
  avgPx: string
  fee: string
  feeCcy: string
  reduceOnly: string
  state: string
  cancelSource?: string
  cancelSourceReason?: string
  cTime: string
  uTime: string
}
type OkxWaiting = {
  instId: string
  algoId: string
  algoClOrdId: string
  /** What it became, once its price came. */
  ordId: string
  ordIdList?: Array<string>
  side: 'buy' | 'sell'
  sz: string
  tgtCcy: string
  slTriggerPx: string
  slOrdPx: string
  tpTriggerPx: string
  tpOrdPx: string
  /** Which of the two it was. */
  actualSide: string
  reduceOnly: string
  closeFraction: string
  state: string
  failCode: string
  cTime: string
  uTime: string
}
type OkxPosition = {
  instId: string
  instType: string
  pos: string
  posSide: 'net' | 'long' | 'short'
  mgnMode: 'cross' | 'isolated'
  avgPx: string
  markPx: string
  liqPx: string
  lever: string
  upl: string
  notionalUsd: string
  imr: string
  margin: string
  mmr: string
}
type OkxMoney = {
  ccy: string
  eq: string
  availBal: string
  availEq: string
}

/** Which of the three companies somebody is a customer of. */
export type OkxCompany = 'eea' | 'us' | 'global'

const EUROPE = new Set(
  (
    'EEA AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO ' +
    'SK SI ES SE IS LI NO'
  ).split(' '),
)
const AMERICA = new Set(['US', 'AU'])

export function companyOf({ region }: Where): OkxCompany {
  const said = (region ?? '').toUpperCase()
  if (EUROPE.has(said)) return 'eea'
  return AMERICA.has(said) ? 'us' : 'global'
}

const HOME: Record<OkxCompany, string> = {
  eea: 'https://eea.okx.com',
  us: 'https://us.okx.com',
  global: 'https://www.okx.com',
}

/** Only the global one lets a web page read what it answers to a key. */
const CLOSED: Record<OkxCompany, string | null> = {
  eea: 'its European accounts',
  us: 'its accounts in the US and Australia',
  global: null,
}

/** An empty text is how it says that there is nothing. */
export const number = (text: string | undefined): number | null =>
  text === undefined || text === '' ? null : Number(text)

const plain = (text: string): string => writeDecimal(decimal(text || 0))

const ask = <T>(
  path: string,
  weight: number,
  read: (data: Array<any>) => T,
): Ask<T> => ({
  to: `/api/v5${path}`,
  weight,
  signed: true,
  read: ({ data }) => read(data),
})

/** Something that changes the account. */
const act = <T>(
  path: string,
  body: object,
  read: (data: Array<any>) => T,
): Ask<T> => ({
  ...ask(path, 1, read),
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  urgent: true,
})

const sign: AccountFile['sign'] = (
  { to, method, headers, body },
  key,
  at,
  where,
) => {
  const moment = new Date(at).toISOString()
  const signed = `${moment}${method ?? 'GET'}${to}${body ?? ''}`
  return {
    to: HOME[companyOf(where)] + to,
    body,
    headers: {
      ...headers,
      'OK-ACCESS-KEY': key.apiKey,
      'OK-ACCESS-SIGN': base64(hmacSha256(key.secret, signed)),
      'OK-ACCESS-TIMESTAMP': moment,
      'OK-ACCESS-PASSPHRASE': key.passphrase,
    },
  }
}

/** The first word on a connection that belongs to somebody. */
export function signIn(key: Key, at: number): string {
  const timestamp = String(Math.floor(at / 1000))
  const signed = `${timestamp}GET/users/self/verify`
  return JSON.stringify({
    op: 'login',
    args: [
      {
        apiKey: key.apiKey,
        passphrase: key.passphrase,
        timestamp,
        sign: base64(hmacSha256(key.secret, signed)),
      },
    ],
  })
}

// Orders

const STATES: Record<string, OrderState> = {
  live: 'open',
  partially_filled: 'open',
  filled: 'filled',
  canceled: 'cancelled',
  mmp_canceled: 'cancelled',
}

/** Came from one order that waited: a trigger, a stop or target, a trail. */
const FROM_ONE = new Set(['6', '7', '25'])
/** Somebody cancelled it, which needs no explaining. */
const BY_USER = '1'

/** An amount of money as coins at this price, for a size that was one. */
const forMoney = (money: string, price: string): string =>
  Number(price) > 0
    ? writeDecimal(divide(decimal(money), decimal(price), 8))
    : '0'

function order(raw: OkxOrder): OrderNews {
  const { algoId, source = '', ordType, avgPx } = raw
  const state = STATES[raw.state] ?? 'open'
  const from = algoId && FROM_ONE.has(source) ? algoId : null
  const isMarket = ordType === 'market' || ordType === 'optimal_limit_ioc'
  const filled = plain(raw.accFillSz)
  return {
    id: from ?? raw.ordId,
    ownId: (from ? raw.algoClOrdId : raw.clOrdId) || undefined,
    ...(from ? { nowId: raw.ordId } : { trigger: null }),
    marketId: raw.instId,
    side: raw.side,
    type: isMarket ? 'market' : 'limit',
    price: raw.px && !isMarket ? plain(raw.px) : null,
    size:
      raw.tgtCcy !== 'quote_ccy'
        ? plain(raw.sz)
        : state === 'open'
          ? forMoney(raw.sz, avgPx)
          : filled,
    filled,
    averagePrice: avgPx ? plain(avgPx) : null,
    fee:
      Number(raw.fee) !== 0
        ? { amount: writeDecimal(negative(raw.fee)), currency: raw.feeCcy }
        : null,
    reduceOnly: raw.reduceOnly === 'true',
    wholePosition: false,
    state,
    why:
      raw.cancelSource && raw.cancelSource !== BY_USER
        ? raw.cancelSourceReason || null
        : null,
    createdAt: Number(raw.cTime),
    updatedAt: Number(raw.uTime),
  }
}

const negative = (text: string) => minus(decimal(0), decimal(text))

function waitingState(raw: OkxWaiting): Partial<OrderNews> {
  switch (raw.state) {
    case 'canceled':
      return { state: 'cancelled' }
    case 'order_failed':
      return {
        state: 'refused',
        why: `Its price came and OKX could not place it (${raw.failCode})`,
      }
    case 'effective': {
      const nowId = raw.ordIdList?.[0] || raw.ordId
      return nowId ? { nowId } : { state: 'filled' }
    }
    default:
      return { state: 'open' }
  }
}

/** An order that waits for its price, or for the first of two. */
function waiting(raw: OkxWaiting): OrderNews {
  const half = (kind: TriggerKind, price: string, at: string) =>
    price ? [{ trigger: { kind, price: plain(price) }, at }] : []
  const halves = [
    ...half('stop', raw.slTriggerPx, raw.slOrdPx),
    ...half('target', raw.tpTriggerPx, raw.tpOrdPx),
  ]
  // Once one of them went off, that is what the order was.
  if (raw.actualSide === 'tp') halves.reverse()
  const [first, second] = halves
  const isMarket = !first || !(Number(first.at) > 0)
  return {
    id: raw.algoId,
    ownId: raw.algoClOrdId || undefined,
    marketId: raw.instId,
    side: raw.side,
    type: isMarket ? 'market' : 'limit',
    price: isMarket ? null : plain(first.at),
    trigger: first?.trigger ?? null,
    otherTrigger: second?.trigger ?? null,
    size:
      raw.tgtCcy === 'quote_ccy'
        ? forMoney(raw.sz, first?.trigger.price ?? '')
        : plain(raw.sz),
    reduceOnly: raw.reduceOnly === 'true',
    wholePosition: Number(raw.closeFraction) > 0,
    createdAt: Number(raw.cTime),
    updatedAt: Number(raw.uTime || raw.cTime),
    ...waitingState(raw),
  }
}

/** What it calls the lists of orders an account hears about. */
const TOPICS = [
  { name: 'orders', socket: 'private' },
  { name: 'orders-algo', socket: 'business' },
]

/** What is told about an account. Nothing when it is about something else. */
export function accountNews(channel: string, data: Array<any>): Array<News> {
  if (channel === 'orders') return [{ on: channel, orders: data.map(order) }]
  if (channel === 'orders-algo') {
    return [{ on: channel, orders: data.filter(isStopOrTarget).map(waiting) }]
  }
  return []
}

export const isAccountTopic = (channel: string): boolean =>
  TOPICS.some(({ name }) => name === channel)

/** Its other kinds wait for something else than a stop or a target price. */
const isStopOrTarget = ({ slTriggerPx, tpTriggerPx }: OkxWaiting): boolean =>
  Boolean(slTriggerPx || tpTriggerPx)

// What went wrong

const ABOUT_KEY = new Set(
  (
    '50035 50100 50101 50103 50104 50105 50106 50107 50108 50109 50110 50111 ' +
    '50112 50113 50114 50119 50120 50121'
  ).split(' '),
)
const NOT_THERE = new Set([
  '51400',
  '51401',
  '51402',
  '51416',
  '51503',
  '51603',
])
/** Too busy, down, or it gave up waiting for itself. It may have done it. */
const IN_TROUBLE = new Set(['50001', '50004', '50013', '50026'])
const TOO_OFTEN = new Set(['50011', '50040', '50061'])
/** What a sign-in is told when it is not taken. */
const NOT_LET_IN = new Set(
  '60004 60005 60006 60007 60009 60024 60032'.split(' '),
)

export const isNotLetIn = (code: string | undefined): boolean =>
  code !== undefined && NOT_LET_IN.has(code)

export function refusal(_: number, answer: any): Refusal | null {
  if (typeof answer?.code !== 'string') return null
  const [first] = Array.isArray(answer.data) ? answer.data : []
  // An answer about a list says 1 or 2 and has the reason next to the order.
  const code: string = first?.sCode || answer.code
  if (code === '0') return null
  const said: string | undefined = first?.sMsg || answer.msg || undefined
  if (code === '51001') return { kind: 'unlisted', said }
  if (NOT_THERE.has(code)) return { kind: 'gone', said }
  // One number for two things.
  if (code === '51412' && /triggered/i.test(said ?? '')) {
    return { kind: 'gone', said }
  }
  if (TOO_OFTEN.has(code)) return { kind: 'busy', said }
  if (IN_TROUBLE.has(code)) return { kind: 'network', said }
  if (ABOUT_KEY.has(code)) return { kind: 'key', said: `${said} (${code})` }
  if (code === '50102') {
    return { kind: 'refused', said: `${said} The clock of this device is off` }
  }
  // A key has a list of coins and one of markets, and starts with neither full.
  if (code === '50123') {
    return {
      kind: 'refused',
      said: 'This API key may not trade this coin. On OKX, edit the key and add the coin to its list',
    }
  }
  if (code === '50124') {
    return {
      kind: 'refused',
      said: 'This API key may not trade this kind of market. On OKX, edit the key and tick it under Markets. X-Perps, the futures of European accounts, are under "Expiry" there',
    }
  }
  // An account in its spot mode takes no futures.
  if (code === '51010') {
    const words = said?.replace(/\.$/, '')
    return {
      kind: 'refused',
      said: `${words}. The mode is a setting on OKX itself, and futures need "Futures mode"`,
    }
  }
  // It wants to hear whether an order is for the long or for the short one.
  if (code === '51000' && said?.includes('posSide')) {
    return {
      kind: 'refused',
      said: 'This account holds a long and a short of the same contract apart. The position mode is a setting on OKX itself, and orders from here need "One-way mode"',
    }
  }
  return { kind: 'refused', said }
}

// The rest

const position = (raw: OkxPosition): PositionNews => {
  const signed = Number(raw.pos)
  const isolated = raw.mgnMode === 'isolated'
  return {
    marketId: raw.instId,
    side: raw.posSide === 'net' ? (signed < 0 ? 'short' : 'long') : raw.posSide,
    size: Math.abs(signed),
    entry: number(raw.avgPx),
    mark: number(raw.markPx),
    liquidation: number(raw.liqPx),
    leverage: number(raw.lever),
    isolated,
    profit: number(raw.upl),
    worth: number(raw.notionalUsd),
    margin: number(isolated ? raw.margin : raw.imr),
    maintenance: number(raw.mmr),
  }
}

const balance = ({ ccy, eq, availBal, availEq }: OkxMoney): Balance => ({
  currency: ccy,
  total: plain(eq),
  // What its profits allow for on top, where it has futures.
  available: plain(availEq || availBal),
})

const TYPES: Partial<Record<MarketKind, Array<string>>> = {
  // Orders in spot on borrowed money are in the same markets.
  spot: ['SPOT', 'MARGIN'],
  // Those settled in dollars are filed as futures.
  perp: ['SWAP', 'FUTURES'],
}

const STOPS = 'ordType=conditional,oco'

export const okxAccount: AccountFile = {
  keyFields: ['apiKey', 'secret', 'passphrase'],
  sign,
  needsApp: (where) => CLOSED[companyOf(where)],

  // Letters and digits, 32 at most.
  ownId: (id) =>
    /^[0-9a-z]{1,32}$/i.test(id)
      ? id
      : [...digest(id).slice(0, 16)]
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join(''),
  // One that waits is only taken in money when it buys.
  takesMoney: ({ market, side, type, hasTrigger }) =>
    market.kind === 'spot' &&
    type === 'market' &&
    (!hasTrigger || side === 'buy'),
  takesPairs: true,
  // A market order whose size is in what somebody receives brings none.
  takesExits: ({ market, side, type, isMoney }) =>
    market.kind === 'perp' || type === 'limit' || isMoney === (side === 'buy'),

  place: (out) => {
    const { id, market, side, size, isMoney, price, exits } = out
    const { trigger, otherTrigger } = out
    const isSpot = market.kind === 'spot'
    const isMarket = out.type === 'market'
    const common = {
      instId: market.id,
      tdMode: isSpot ? 'cash' : 'cross',
      side,
      sz: size,
      // Said every time, because a buy and a sale start out differently. Only a
      // sale that waits has nothing to say: that is always in coins.
      ...(isSpot && isMarket && !(trigger && side === 'sell')
        ? { tgtCcy: isMoney ? 'quote_ccy' : 'base_ccy' }
        : {}),
      ...(out.reduceOnly ? { reduceOnly: true } : {}),
    }
    const wait = (kind: TriggerKind, at: string, then: string | null) =>
      kind === 'stop'
        ? { slTriggerPx: at, slOrdPx: then ?? AT_MARKET }
        : { tpTriggerPx: at, tpOrdPx: then ?? AT_MARKET }
    if (trigger) {
      return act(
        '/trade/order-algo',
        {
          ...common,
          ordType: otherTrigger ? 'oco' : 'conditional',
          algoClOrdId: id,
          ...wait(trigger.kind, trigger.price, price),
          ...(otherTrigger
            ? wait(otherTrigger.kind, otherTrigger.price, null)
            : {}),
        },
        ([{ algoId }]) => ({ id: algoId }),
      )
    }
    return act(
      '/trade/order',
      {
        ...common,
        ordType: isMarket ? 'market' : out.postOnly ? 'post_only' : 'limit',
        clOrdId: id,
        ...(isMarket ? {} : { px: price }),
        ...(exits.length > 0
          ? {
              attachAlgoOrds: [
                Object.assign(
                  {},
                  ...exits.map((exit) => wait(exit.kind, exit.trigger, null)),
                ),
              ],
            }
          : {}),
      },
      ([{ ordId }]) => ({ id: ordId }),
    )
  },
  cancel: ({ id: instId }, id) => [
    act('/trade/cancel-order', { instId, ordId: id }, () => {}),
    act('/trade/cancel-algos', [{ instId, algoId: id }], () => {}),
  ],
  order: ({ id: instId }, which) => {
    const [plainly, waitingFor] =
      'id' in which
        ? [`ordId=${which.id}`, `algoId=${which.id}`]
        : [`clOrdId=${which.ownId}`, `algoClOrdId=${which.ownId}`]
    return [
      ask(`/trade/order?instId=${instId}&${plainly}`, 1, ([raw]) =>
        raw ? order(raw) : null,
      ),
      ask(`/trade/order-algo?${waitingFor}`, 2, ([raw]) =>
        raw ? waiting(raw) : null,
      ),
    ]
  },
  openOrders: () => ({
    asks: [
      ask('/trade/orders-pending', 1, (data) => data.map(order)),
      ask(`/trade/orders-algo-pending?${STOPS}`, 2, (data) =>
        data.map(waiting),
      ),
    ],
    read: (lists: Array<Array<OrderNews>>) => lists.flat(),
  }),
  // The last seven days. One that waited and went off is told by what it became.
  pastOrders: (_, kinds) => ({
    asks: [
      ...kinds
        .flatMap((kind) => TYPES[kind] ?? [])
        .map((type) =>
          ask(`/trade/orders-history?instType=${type}`, 1, (data) =>
            data.map(order),
          ),
        ),
      ...['canceled', 'order_failed'].map((state) =>
        ask(`/trade/orders-algo-history?${STOPS}&state=${state}`, 2, (data) =>
          data.map(waiting),
        ),
      ),
    ],
    read: (lists: Array<Array<OrderNews>>) => lists.flat(),
  }),
  watch: () =>
    TOPICS.map(({ name, socket }) => ({
      name,
      ask: { channel: name, instType: 'ANY' },
      socket,
    })),

  balances: (_, kinds) => ({
    asks: [
      ask('/account/balance', 4, ([account]) => account?.details ?? []),
      ...(kinds.includes('perp')
        ? [ask('/account/config', 8, ([account]) => account?.settleCcy)]
        : []),
    ],
    read: ([details, dollar]: [Array<OkxMoney>, string?]) =>
      details
        .filter(({ eq }) => Number(eq) > 0)
        .map((raw) => ({
          ...balance(raw),
          ...(raw.ccy === dollar && dollar !== 'USD' ? { settles: 'USD' } : {}),
        })),
  }),
  positions: () =>
    ask('/account/positions', 4, (data: Array<OkxPosition>) =>
      data
        .filter(({ instType }) => TYPES.perp?.includes(instType))
        .filter(({ pos }) => Number(pos) !== 0)
        .map(position),
    ),
  // Whether a position has money of its own is said by each order there.
  onlyCross: true,
  leverage: ({ id }) =>
    ask(
      `/account/leverage-info?instId=${id}&mgnMode=cross`,
      2,
      ([{ lever }]) => ({ times: Number(lever), isolated: false }),
    ),
  setLeverage: ({ id }, { times }) => [
    act(
      '/account/set-leverage',
      { instId: id, lever: String(times), mgnMode: 'cross' },
      () => {},
    ),
  ],
}

/** Where a price would be, for an order that takes any. */
const AT_MARKET = '-1'
