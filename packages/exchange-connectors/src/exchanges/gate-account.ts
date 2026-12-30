// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders for coins at Gate.
 *
 * What is not obvious about it:
 * - It has two kinds of account under one kind of key. In a unified one the
 *   money is in one place for everything and has an address of its own, and a
 *   stop has to say so. An order goes the same way in both.
 * - A key is only for what was ticked when it was made, also for asking which
 *   kind of account it is for.
 * - An order that waits for a trigger is a thing apart: another address, another
 *   number, and no id of ours. When its trigger goes off an order takes its
 *   place, and its message says which one.
 * - Such an order waits for as long as it says and is gone after that. The
 *   longest it may say is written nowhere, only that more is refused.
 * - A purchase at market is sized in money and a sale in coins. A purchase of so
 *   many coins goes as a limit order that takes what is there.
 * - Of such a purchase a crumb of money is left, and it is called cancelled.
 * - An order that is over goes by our id for one hour. After that only a list
 *   has it.
 * - A trade may cost its own coin, or GT, or points.
 */

import { decimal, minus, plus, writeDecimal } from '../core/decimal'
import { digest512, hex } from '../core/hmac'
import { kindOf, rises } from '../core/trigger'
import {
  above0,
  ask,
  coinOf,
  momentOf,
  nameOf,
  named,
  plain,
  seal,
} from './gate-shared'
import type { GateTopic } from './gate-shared'
import type {
  AccountFile,
  Ask,
  News,
  OrderNews,
  OrderOut,
  OrderShape,
  Topic,
} from '../format'
import type { Balance, Key, OrderState, Side } from '../types'

/** What an order says of itself, asked for and on the socket. */
type GateOrder = {
  id: string
  /** Ours begins with "t-", and others say where they came from. */
  text?: string
  currency_pair: string
  type: string
  side: string
  account?: string
  time_in_force?: string
  amount: string
  price: string
  /** Of what `amount` counts. */
  left: string
  avg_deal_price?: string
  fee?: string
  fee_currency?: string
  gt_fee?: string
  point_fee?: string
  create_time_ms: string | number
  update_time_ms: string | number
}
type GateAnswer = GateOrder & {
  status: string
  /** In coins, whatever `amount` counts. */
  filled_amount?: string
}
type GateOrderNews = GateOrder & { event: string; finish_as?: string }

type GateStop = {
  id: number | string
  market: string
  trigger: { price: string; rule: string; expiration: number }
  put: {
    type: string
    side: string
    price: string
    amount: string
    account?: string
  }
  status: string
  reason?: string
  fired_order_id?: number | string
  /** In seconds. */
  ctime: number
  ftime?: number
}
type GateStopNews = {
  id: number | string
  market: string
  side: string
  trigger_price: string
  trigger_rule: string
  amount: string
  reason?: string
  err_msg?: string
  fired_order_id?: number | string
  /** In milliseconds. */
  ctime: number
  ftime?: number
}

const ORDERS = '/spot/orders'
const STOPS = '/spot/price_orders'

const DAY_S = 86_400
/** How long to have a stop wait, best first. */
const WAITS_DAYS = [30, 7, 1]

const PAGE = 100

// Reading

const sideOf = (side: string): Side => (side === 'sell' ? 'sell' : 'buy')

/** Orders on borrowed money come by here too. */
const isOnCoins = ({ account }: { account?: string }): boolean =>
  !account?.includes('margin')

function feeOf(raw: GateOrder): OrderNews['fee'] {
  const { fee, fee_currency: currency, gt_fee: gt, point_fee: points } = raw
  if (fee && currency && above0(fee)) {
    return { amount: plain(fee), currency: coinOf(currency) }
  }
  if (gt && above0(gt)) return { amount: plain(gt), currency: 'GT' }
  if (points && above0(points)) {
    return { amount: plain(points), currency: 'POINT' }
  }
  return null
}

/** What an answer and a message have in common. */
function order(raw: GateOrder, state: OrderState, bought?: string): OrderNews {
  const isAtMarket = raw.type === 'market' || raw.time_in_force === 'ioc'
  const isMoney = raw.type === 'market' && raw.side === 'buy'
  const filled = isMoney
    ? bought && plain(bought)
    : writeDecimal(minus(decimal(raw.amount), decimal(raw.left)))
  const hasTraded = above0(raw.avg_deal_price) !== null
  return {
    id: String(raw.id),
    ownId: raw.text?.startsWith('t-') ? raw.text.slice(2) : undefined,
    marketId: raw.currency_pair,
    side: sideOf(raw.side),
    type: isAtMarket ? 'market' : 'limit',
    price: isAtMarket ? null : plain(raw.price),
    // One in money has no size in coins until it is over.
    size: !isMoney ? plain(raw.amount) : state === 'open' ? undefined : filled,
    filled,
    averagePrice: hasTraded ? plain(raw.avg_deal_price ?? 0) : null,
    fee: feeOf(raw),
    // There is always a crumb left of the money.
    state: state === 'cancelled' && isMoney && hasTraded ? 'filled' : state,
    createdAt: momentOf(raw.create_time_ms),
    updatedAt: momentOf(raw.update_time_ms),
  }
}

const answered = (raw: GateAnswer): OrderNews =>
  order(
    raw,
    raw.status === 'open'
      ? 'open'
      : raw.status === 'closed'
        ? 'filled'
        : 'cancelled',
    raw.filled_amount,
  )

const told = (raw: GateOrderNews): OrderNews =>
  order(
    raw,
    raw.event !== 'finish'
      ? 'open'
      : raw.finish_as === 'filled'
        ? 'filled'
        : 'cancelled',
  )

/** It writes 0 for "none yet". */
const numberOf = (id: number | string | undefined): string | undefined =>
  id && String(id) !== '0' ? String(id) : undefined

/** What became of it is told under its new number, once it has one. */
function endOf(
  fired: string | undefined,
  isOpen: boolean,
  why: string | undefined,
): Pick<OrderNews, 'nowId' | 'state' | 'why'> {
  if (fired) return { nowId: fired }
  return isOpen ? { state: 'open' } : { state: 'cancelled', why: why || null }
}

function stop(raw: GateStop): OrderNews {
  const { trigger, put } = raw
  const side = sideOf(put.side)
  const isAtMarket = put.type === 'market'
  return {
    id: String(raw.id),
    marketId: raw.market,
    side,
    type: isAtMarket ? 'market' : 'limit',
    price: isAtMarket ? null : plain(put.price),
    trigger: {
      kind: kindOf(side, trigger.rule === '>='),
      price: plain(trigger.price),
    },
    size: plain(put.amount),
    ...endOf(
      numberOf(raw.fired_order_id),
      raw.status === 'open',
      raw.status === 'expired'
        ? 'It waited for as long as Gate lets an order wait'
        : raw.reason,
    ),
    createdAt: raw.ctime * 1000,
    updatedAt: (raw.ftime || raw.ctime) * 1000,
  }
}

/** Whether it goes at market is not in here, so the core asks for it. */
function stopNews(raw: GateStopNews): OrderNews {
  const side = sideOf(raw.side)
  return {
    id: String(raw.id),
    marketId: raw.market,
    side,
    trigger: {
      kind: kindOf(side, raw.trigger_rule === '>='),
      price: plain(raw.trigger_price),
    },
    size: plain(raw.amount),
    ...endOf(
      numberOf(raw.fired_order_id),
      !raw.ftime,
      raw.err_msg || raw.reason,
    ),
    createdAt: raw.ctime,
    updatedAt: raw.ftime || raw.ctime,
  }
}

const ON_ORDERS = 'spot.orders'
const ON_STOPS = 'spot.priceorders'
const OF_ALL = ['!all']

export function gateAccountNews(channel: string, result: any): Array<News> {
  const on = nameOf(channel, OF_ALL)
  switch (channel) {
    case ON_ORDERS: {
      const all = (result as Array<GateOrderNews>).filter(isOnCoins)
      return [{ on, orders: all.map(told) }]
    }
    case ON_STOPS:
      return [{ on, orders: [stopNews(result as GateStopNews)] }]
    default:
      return []
  }
}

const topic = (channel: string, key: Key): Topic => ({
  name: nameOf(channel, OF_ALL),
  ask: { channel, payload: OF_ALL, key } satisfies GateTopic,
})

// Requests

const own = <T>(to: string, read: (answer: any) => T): Ask<T> => ({
  ...ask(to, read),
  signed: true,
})

/** Changes something, and does not wait for its turn. */
const act = <T>(
  method: 'POST' | 'DELETE',
  to: string,
  about: Record<string, unknown> | null,
  read: (answer: any) => T,
): Ask<T> => ({
  ...own(to, read),
  method,
  urgent: true,
  ...(about ? { body: JSON.stringify(about) } : {}),
})

/** All of a list that takes a number to begin at. */
const allOf = <TRaw>(
  path: string,
  read: (raw: TRaw) => OrderNews,
): Ask<Array<OrderNews>> => {
  const to = (offset: number) => `${path}&limit=${PAGE}&offset=${offset}`
  return {
    ...own(to(0), (pages: Array<Array<TRaw>>) => pages.flat().map(read)),
    next: (all: Array<TRaw>, from) => {
      const offset = Number(from.split('offset=')[1])
      return all.length < PAGE ? null : to(offset + PAGE)
    },
  }
}

type GateOpen = Array<{ orders: Array<GateAnswer> }>

/** Every market that has some, with so many of each to a page. */
const allOpen = (): Ask<Array<OrderNews>> => {
  const to = (page: number) => `/spot/open_orders?limit=${PAGE}&page=${page}`
  return {
    ...own(to(1), (pages: Array<GateOpen>) =>
      pages
        .flat()
        .flatMap(({ orders }) => orders)
        .filter(isOnCoins)
        .map(answered),
    ),
    next: (markets: GateOpen, from) => {
      const page = Number(from.split('page=')[1])
      const hasMore = markets.some(({ orders }) => orders.length >= PAGE)
      return hasMore ? to(page + 1) : null
    },
  }
}

const finished = <T>(read: (all: Array<GateAnswer>) => T, about = ''): Ask<T> =>
  own(`${ORDERS}?status=finished&limit=${PAGE}${about}`, read)

// Which kind of account it is

const isRefusedFor = (said: string) => said.startsWith('FORBIDDEN')

/** A key that may not ask gets the kind everybody begins with. */
const isUnified = (): Ask<boolean> => ({
  ...own('/unified/unified_mode', ({ mode }) => mode !== 'classic'),
  orElse: (said) =>
    isRefusedFor(said)
      ? {
          // 1 is classic and 2 is unified.
          ...own('/account/detail', ({ key }) => key?.mode === 2),
          orElse: (again) => (isRefusedFor(again) ? { answer: false } : null),
        }
      : null,
})

// Orders

/** A purchase of so many coins at market, which it has no order for. */
const isMadeUp = ({ type, side, isMoney, hasTrigger }: OrderShape): boolean =>
  type === 'market' && side === 'buy' && !isMoney && !hasTrigger

/** The dollars somebody pays in, on a book that is one for several. */
const quoteOf = ({ market }: OrderOut) =>
  (market.own as { hasSeveralQuotes?: true } | undefined)?.hasSeveralQuotes
    ? { trade_quote: market.quote }
    : {}

/** One that waits, for the longest of these times that Gate takes. */
function waiting(
  out: OrderOut,
  account: string,
  [days, ...shorter]: Array<number> = WAITS_DAYS,
): Ask<{ id: string }> {
  const { market, side, type, size, price, trigger } = out
  if (!trigger || days === undefined) throw new Error('It waits for nothing')
  return {
    ...act(
      'POST',
      STOPS,
      {
        trigger: {
          price: trigger.price,
          rule: rises(side, trigger) ? '>=' : '<=',
          expiration: days * DAY_S,
        },
        put: {
          type,
          side,
          // It has to be there at market too, where it means nothing.
          price,
          amount: size,
          account,
          time_in_force: type === 'market' ? 'ioc' : 'gtc',
        },
        market: market.id,
      },
      ({ id, id_string: text }) => ({ id: text || String(id) }),
    ),
    orElse: (said) =>
      shorter.length > 0 && /expiration/i.test(said)
        ? waiting(out, account, shorter)
        : null,
  }
}

const place =
  (account: string): AccountFile['place'] =>
  (out) => {
    if (out.trigger) return waiting(out, account)
    const { id, market, side, type, size, isMoney, price, postOnly } = out
    const isAtMarket = type === 'market'
    return act(
      'POST',
      ORDERS,
      {
        text: `t-${id}`,
        currency_pair: market.id,
        type: isMadeUp({ ...out, hasTrigger: false }) ? 'limit' : type,
        side,
        amount: size,
        ...(price === null || isMoney ? {} : { price }),
        time_in_force: isAtMarket ? 'ioc' : postOnly ? 'poc' : 'gtc',
        ...quoteOf(out),
      },
      (raw: GateAnswer) => {
        const { filled, averagePrice } = answered(raw)
        return {
          id: String(raw.id),
          ...(filled && averagePrice ? { filled, averagePrice } : {}),
        }
      },
    )
  }

const byId = (market: string, id: string): Ask<OrderNews | null> =>
  own(`${ORDERS}/${id}?${named(market)}`, answered)

/** `held` is what waits in orders. */
const balance = (currency: string, available: string, held: string) => ({
  currency: coinOf(currency),
  total: writeDecimal(plus(decimal(available), decimal(held))),
  available: plain(available),
})

const classic: AccountFile = {
  keyFields: ['apiKey', 'secret'],
  // Its prices may be read by any page.
  needsApp: () => 'its accounts',
  sign: ({ to, method = 'GET', body }, key, at) => {
    const [path, about = ''] = to.split('?')
    const ts = String(Math.floor(at / 1000))
    const words = [
      method,
      `/api/v4${path}`,
      // As it was before it became part of an address.
      decodeURIComponent(about),
      hex(digest512(body ?? '')),
      ts,
    ].join('\n')
    return {
      to,
      body,
      headers: {
        KEY: key.apiKey,
        Timestamp: ts,
        SIGN: seal(key, words),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
    }
  },

  // 28 letters, digits, dots, dashes and underscores after its "t-".
  ownId: (id) => id.replace(/[^\w.-]/g, '').slice(0, 28),
  worstPrice: {
    market: 0.05,
    trigger: 0.05,
    for: (shape) =>
      isMadeUp(shape) ||
      (shape.type === 'market' && shape.side === 'sell' && shape.hasTrigger),
  },
  takesMoney: ({ type, side, hasTrigger }) =>
    type === 'market' && side === 'buy' && !hasTrigger,
  triggersAreLimits: 'buy',
  triggersAreNameless: true,
  place: place('normal'),

  cancel: ({ id: market }, id) => [
    act('DELETE', `${ORDERS}/${id}?${named(market)}`, null, () => {}),
    act('DELETE', `${STOPS}/${id}`, null, () => {}),
  ],
  order: ({ id: market }, which) =>
    'id' in which
      ? [byId(market, which.id), own(`${STOPS}/${which.id}`, stop)]
      : [
          byId(market, `t-${which.ownId}`),
          finished(
            (all) => {
              const text = `t-${which.ownId}`
              const found = all.find((each) => each.text === text)
              return found ? answered(found) : null
            },
            `&${named(market)}`,
          ),
        ],
  linksLater: true,

  openOrders: () => ({
    asks: [allOpen(), allOf(`${STOPS}?status=open`, stop)],
    read: (all: Array<Array<OrderNews>>) => all.flat(),
  }),
  pastOrders: () => ({
    asks: [
      finished((all) => all.filter(isOnCoins).map(answered)),
      own(`${STOPS}?status=finished&limit=${PAGE}`, (all: Array<GateStop>) =>
        all.map(stop),
      ),
    ],
    read: (all: Array<Array<OrderNews>>) => all.flat(),
  }),
  watch: (key) => [topic(ON_ORDERS, key), topic(ON_STOPS, key)],

  balances: () => ({
    asks: [
      own('/spot/accounts', (all: Array<any>) =>
        all.map(({ currency, available, locked }) =>
          balance(currency, available, locked),
        ),
      ),
    ],
    read: ([all]: [Array<Balance>]) => all,
  }),
}

export const gateAccount: AccountFile = {
  ...classic,
  otherKind: {
    is: isUnified,
    file: {
      ...classic,
      place: place('unified'),
      balances: () => ({
        asks: [
          own(
            '/unified/accounts',
            ({ balances }: { balances: Record<string, any> }) =>
              Object.entries(balances).map(
                ([currency, { available, freeze }]) =>
                  balance(currency, available, freeze),
              ),
          ),
        ],
        read: ([all]: [Array<Balance>]) => all,
      }),
    },
  },
}
