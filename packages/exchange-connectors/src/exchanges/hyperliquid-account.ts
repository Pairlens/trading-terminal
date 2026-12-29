// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders on Hyperliquid.
 *
 * What is not obvious about it:
 * - There are no keys to ask for. An account is an address, and anybody may
 *   read it. Orders are signed with an API wallet, a second key that trades for
 *   the address and cannot move its money. It lasts 180 days at most.
 * - Its answers about an order never say what it filled at. Its trades do.
 * - The messages about orders do not say whose they are, what kind of order it
 *   is or that a part of it filled.
 * - An order that waits for a trigger keeps its number when it goes off, and
 *   from then on looks like it never had one.
 * - "filled" also stands for a market order that got only a part.
 * - Stops and targets have to be reduce-only.
 * - Where the money is depends on how somebody set up the account. See
 *   `balances`.
 */

import { decimal, minus, writeDecimal } from '../core/decimal'
import { pack } from '../core/msgpack'
import {
  addressOf,
  hash,
  join,
  numberBytes,
  signHash,
  toHex,
  typedHash,
} from '../core/wallet'
import type { Packable } from '../core/msgpack'
import type {
  AccountFile,
  Ask,
  Fill,
  News,
  OrderNews,
  Placed,
  PositionNews,
} from '../format'
import type { Balance, Key, Leverage, Market, OrderState } from '../types'

type HlOrder = {
  coin: string
  side: 'A' | 'B'
  limitPx: string
  sz: string
  origSz: string
  oid: number
  timestamp: number
  cloid?: string | null
  /** The rest is missing from a message, and there from a request. */
  orderType?: string
  tif?: string | null
  isTrigger?: boolean
  triggerPx?: string
  isPositionTpsl?: boolean
  reduceOnly?: boolean
}
type HlOrderRow = { order: HlOrder; status: string; statusTimestamp: number }
type HlFill = {
  coin: string
  px: string
  sz: string
  side: 'A' | 'B'
  time: number
  oid: number
  tid: number
  cloid?: string | null
  fee: string
  feeToken: string
}
type HlPerpState = {
  marginSummary: { accountValue: string }
  withdrawable: string
  assetPositions: Array<{
    position: {
      coin: string
      szi: string
      entryPx: string | null
      positionValue: string
      unrealizedPnl: string
      liquidationPx: string | null
      marginUsed: string
      leverage: { type: 'cross' | 'isolated'; value: number }
    }
  }>
}
type HlSpotState = {
  balances: Array<{ coin: string; total: string; hold: string }>
  tokenToAvailableAfterMaintenance?: unknown
}
type HlPlaced =
  | { resting: { oid: number } }
  | { filled: { oid: number; totalSz: string; avgPx: string } }
  | { error: string }
  | string

const JSON_HEADERS = { 'Content-Type': 'application/json' }

export const info = <T>(
  body: object,
  weight: number,
  read: (answer: any) => T,
): Ask<T> => ({
  to: '/info',
  method: 'POST',
  headers: JSON_HEADERS,
  body: JSON.stringify(body),
  weight,
  read,
})

/** Something only the owner may do. `sign` puts the rest around it. */
const act = <T>(action: Packable, read: (answer: any) => T): Ask<T> => ({
  to: '/exchange',
  method: 'POST',
  headers: JSON_HEADERS,
  body: JSON.stringify(action),
  signed: true,
  urgent: true,
  read,
})

// What it signs is always meant for this one, on both of its networks.
const DOMAIN = {
  name: 'Exchange',
  version: '1',
  chainId: 1337n,
  verifyingContract: '0x0000000000000000000000000000000000000000',
}

const sign: AccountFile['sign'] = ({ to, headers, body }, key, at, where) => {
  const action = JSON.parse(body as string) as Packable
  // The zero stands for "not on behalf of a vault".
  const packed = join(pack(action), numberBytes(at, 8), new Uint8Array([0]))
  const signature = signHash(
    typedHash(DOMAIN, {
      type: 'Agent',
      fields: [
        { name: 'source', type: 'string' },
        { name: 'connectionId', type: 'bytes32' },
      ],
      values: { source: where.paper ? 'b' : 'a', connectionId: hash(packed) },
    }),
    key.privateKey,
  )
  return { to, headers, body: JSON.stringify({ action, nonce: at, signature }) }
}

const assetOf = ({ own }: Market): number => own?.asset as number

function stateOf(status: string, left: string): OrderState {
  if (status === 'filled') return Number(left) > 0 ? 'cancelled' : 'filled'
  if (/rejected$/i.test(status)) return 'refused'
  if (/cancel(ed)?$/i.test(status)) return 'cancelled'
  return 'open'
}

/** What only a request says about an order. */
function detailsOf(order: HlOrder): Partial<OrderNews> {
  const { orderType, triggerPx } = order
  if (orderType === undefined) return {}
  // One that takes what is there and never waits is a market order, however
  // it is spelled.
  const isMarket =
    /Market$/.test(orderType) || (orderType === 'Limit' && order.tif === 'Ioc')
  return {
    type: isMarket ? 'market' : 'limit',
    trigger:
      order.isTrigger && triggerPx
        ? {
            price: writeDecimal(decimal(triggerPx)),
            kind: orderType.startsWith('Stop') ? 'stop' : 'target',
          }
        : null,
    reduceOnly: order.reduceOnly,
    wholePosition: order.isPositionTpsl,
  }
}

function orderNews({ order, status, statusTimestamp }: HlOrderRow): OrderNews {
  const state = stateOf(status, order.sz)
  const isPlain = ['open', 'filled', 'triggered', 'canceled'].includes(status)
  return {
    id: String(order.oid),
    ownId: order.cloid ?? undefined,
    marketId: order.coin,
    side: order.side === 'B' ? 'buy' : 'sell',
    price: writeDecimal(decimal(order.limitPx)),
    size: writeDecimal(decimal(order.origSz)),
    filled: writeDecimal(minus(decimal(order.origSz), decimal(order.sz))),
    state,
    why: isPlain ? null : status,
    createdAt: order.timestamp,
    updatedAt: statusTimestamp,
    ...detailsOf(order),
  }
}

const openOrder = (order: HlOrder): OrderNews =>
  orderNews({ order, status: 'open', statusTimestamp: order.timestamp })

const fill = (raw: HlFill): Fill => ({
  id: String(raw.tid),
  orderId: String(raw.oid),
  ownId: raw.cloid ?? null,
  marketId: raw.coin,
  side: raw.side === 'B' ? 'buy' : 'sell',
  price: raw.px,
  size: raw.sz,
  fee: { amount: raw.fee, currency: raw.feeToken },
  ts: raw.time,
})

function placed([first, ...exits]: Array<HlPlaced>): Placed {
  const lost = exits.find((each) => typeof each === 'object' && 'error' in each)
  const butNot = lost ? { butNot: lost.error } : {}
  if (typeof first === 'object' && 'resting' in first) {
    return { id: String(first.resting.oid), ...butNot }
  }
  const { filled } = first as Extract<HlPlaced, { filled: object }>
  return {
    id: String(filled.oid),
    filled: writeDecimal(decimal(filled.totalSz)),
    averagePrice: writeDecimal(decimal(filled.avgPx)),
    ...butNot,
  }
}

function balances([spot, perp]: [HlSpotState, HlPerpState]): Array<Balance> {
  // One wallet for everything. Of what is in it, `hold` is taken: by orders,
  // and by positions. Less than nothing is what an account may borrow.
  if (spot.tokenToAvailableAfterMaintenance !== undefined) {
    return spot.balances
      .filter(({ coin, total }) => Number(total) > 0 && !coin.startsWith('+'))
      .map(({ coin, total, hold }) => ({
        currency: coin,
        total: writeDecimal(decimal(total)),
        available: writeDecimal(
          hold.startsWith('-')
            ? decimal(total)
            : minus(decimal(total), decimal(hold)),
        ),
      }))
  }
  // Futures have a wallet of their own, and only what is in it counts here.
  const { accountValue } = perp.marginSummary
  if (Number(accountValue) === 0) return []
  return [
    {
      currency: 'USDC',
      total: writeDecimal(decimal(accountValue)),
      available: writeDecimal(decimal(perp.withdrawable)),
    },
  ]
}

const positions = ({ assetPositions }: HlPerpState): Array<PositionNews> =>
  assetPositions.map(({ position }) => {
    const signed = Number(position.szi)
    const size = Math.abs(signed)
    const worth = Number(position.positionValue)
    return {
      marketId: position.coin,
      side: signed < 0 ? 'short' : 'long',
      size,
      entry: numberOf(position.entryPx),
      mark: size > 0 ? worth / size : null,
      liquidation: numberOf(position.liquidationPx),
      leverage: position.leverage.value,
      isolated: position.leverage.type === 'isolated',
      profit: Number(position.unrealizedPnl),
      worth,
      margin: Number(position.marginUsed),
      // It names one for the whole account and none for a position.
      maintenance: null,
    }
  })

const numberOf = (text: string | null): number | null =>
  text === null ? null : Number(text)

/** What it calls the things an account hears about. */
const TOPICS = ['orderUpdates', 'userFills', 'openOrders']

/** Reads a frame about an account. Nothing when it is about something else. */
export function accountNews(channel: string, data: any): Array<News> {
  switch (channel) {
    case 'subscriptionResponse': {
      const { type } = data.subscription
      return data.method === 'subscribe' && TOPICS.includes(type)
        ? [{ on: type, joined: true }]
        : []
    }
    case 'orderUpdates':
      return [{ on: channel, orders: data.map(orderNews) }]
    case 'openOrders':
      return [{ on: channel, orders: data.orders.map(openOrder), whole: true }]
    case 'userFills':
      return [
        {
          on: channel,
          fills: data.fills.map(fill),
          whole: data.isSnapshot ?? false,
        },
      ]
    default:
      return []
  }
}

/** Every "no" to an order or a cancel. */
export function accountRefusal(answer: any): string | null {
  if (answer?.status === 'err') return String(answer.response)
  const first = answer?.response?.data?.statuses?.[0]
  return first?.error ?? null
}

/** Its words for a signature that belongs to nobody who may trade here. */
export const isAboutKey = (said: string): boolean =>
  /does not exist|must deposit/i.test(said)

const walletOf = (key: Key): string => addressOf(key.privateKey)

const statuses = (answer: any) => answer.response.data.statuses

export const hyperliquidAccount: AccountFile = {
  keyFields: ['address', 'privateKey'],
  keyTrouble: (key) => {
    if (!/^0x[0-9a-f]{40}$/i.test(key.address)) {
      return 'An address on Hyperliquid is 0x and 40 letters and digits'
    }
    if (!/^(0x)?[0-9a-f]{64}$/i.test(key.privateKey)) {
      return 'The private key of an API wallet is 64 letters and digits'
    }
    if (walletOf(key) === key.address.toLowerCase()) {
      return 'This key belongs to the address itself. It takes the address your money is on and the key of an API wallet, which can trade and cannot move the money'
    }
    return null
  },
  checkKey: (key) =>
    info(
      { type: 'userRole', user: walletOf(key) },
      60,
      (answer: { role: string; data?: { user: string } }) => {
        if (answer.role !== 'agent') {
          return 'Hyperliquid does not know this API wallet. It may have run out'
        }
        return answer.data?.user.toLowerCase() === key.address.toLowerCase()
          ? null
          : 'This API wallet belongs to another address'
      },
    ),
  sign,

  // 16 bytes. Ours are that already, and any other text is made into them.
  ownId: (id) =>
    /^(0x)?[0-9a-f]{32}$/i.test(id)
      ? `0x${id.toLowerCase().replace(/^0x/, '')}`
      : toHex(hash(new TextEncoder().encode(id)).slice(0, 16)),
  // What its own programs allow.
  worstPrice: { market: 0.05, trigger: 0.1 },
  triggersClose: true,
  takesExits: () => true,

  place: (order) => {
    const { market, size, trigger, exits } = order
    const a = assetOf(market)
    const isBuy = order.side === 'buy'
    const triggered = (at: string, isStop: boolean, isMarket: boolean) => ({
      trigger: { isMarket, triggerPx: at, tpsl: isStop ? 'sl' : 'tp' },
    })
    const wait =
      order.type === 'market' ? 'Ioc' : order.postOnly ? 'Alo' : 'Gtc'
    return act(
      {
        type: 'order',
        // Its signature covers the fields in this order.
        orders: [
          {
            a,
            b: isBuy,
            p: order.price,
            s: size,
            r: order.reduceOnly,
            t: trigger
              ? triggered(
                  trigger.price,
                  trigger.kind === 'stop',
                  order.type === 'market',
                )
              : { limit: { tif: wait } },
            c: order.id,
          },
          ...exits.map((exit) => ({
            a,
            b: !isBuy,
            p: exit.price,
            s: size,
            r: true,
            t: triggered(exit.trigger, exit.kind === 'stop', true),
          })),
        ],
        grouping: exits.length > 0 ? 'normalTpsl' : 'na',
      },
      (answer) => placed(statuses(answer)),
    )
  },
  cancel: (market, id) => [
    act(
      { type: 'cancel', cancels: [{ a: assetOf(market), o: Number(id) }] },
      () => {},
    ),
  ],
  order: (_, which, { address }) => [
    info(
      {
        type: 'orderStatus',
        user: address,
        oid: 'id' in which ? Number(which.id) : which.ownId,
      },
      2,
      (answer: { status: string; order?: HlOrderRow }) =>
        answer.order ? orderNews(answer.order) : null,
    ),
  ],
  openOrders: ({ address }) => ({
    asks: [
      info({ type: 'frontendOpenOrders', user: address }, 20, (all) => all),
    ],
    read: ([all]: [Array<HlOrder>]) => all.map(openOrder),
  }),
  streamsOpenOrders: true,
  // One row for each thing that happened to an order, the last 2,000.
  pastOrders: ({ address }) => ({
    asks: [
      info({ type: 'historicalOrders', user: address }, 120, (all) => all),
    ],
    read: ([all]: [Array<HlOrderRow>]) => all.map(orderNews),
  }),
  fills: ({ address }) =>
    info({ type: 'userFills', user: address }, 120, (answer: Array<HlFill>) =>
      answer.map(fill),
    ),
  watch: ({ address }) =>
    TOPICS.map((type) => ({ name: type, ask: { type, user: address } })),

  balances: ({ address }) => ({
    asks: ['spotClearinghouseState', 'clearinghouseState'].map((type) =>
      info({ type, user: address }, 2, (answer) => answer),
    ),
    read: balances,
  }),
  positions: ({ address }) =>
    info({ type: 'clearinghouseState', user: address }, 2, positions),
  leverage: ({ id }, { address }) =>
    info(
      { type: 'activeAssetData', user: address, coin: id },
      20,
      ({ leverage }: { leverage: { type: string; value: number } }) =>
        ({
          times: leverage.value,
          isolated: leverage.type === 'isolated',
        }) satisfies Leverage,
    ),
  setLeverage: (market, { times, isolated }) => [
    act(
      {
        type: 'updateLeverage',
        asset: assetOf(market),
        isCross: !isolated && !market.own?.onlyIsolated,
        leverage: times,
      },
      () => {},
    ),
  ],
}
