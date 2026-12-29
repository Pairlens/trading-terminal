// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What an account hears about its orders, put together.
 *
 * Exchanges say it in pieces. One message says that an order is over and
 * another what it was filled at, in any order, and a third kind lists all that
 * is open. Out of this comes one thing: an order, whole, each time something
 * about it changed. An order is not told as filled before its price is known,
 * because whoever counts a profit counts it then.
 *
 * It opens no connection. It is handed what came in, and two ways to ask.
 */

import {
  compare,
  decimal,
  divide,
  multiply,
  plus,
  writeDecimal,
} from './decimal'
import type { Fill, OrderNews, OrderOut } from '../format'
import type { AccountOrder, Market } from '../types'
import type { Decimal } from './decimal'

export type OrderKeeperOptions = {
  market: (id: string) => Market | null
  order: (market: Market, id: string) => Promise<OrderNews | null>
  /** Our last trades. Left out when an order says itself what it filled at. */
  fills?: () => Promise<Array<Fill>>
  say: (order: AccountOrder) => void
}

type Kept = {
  news: OrderNews
  fills: Map<string, Fill>
  /** What was told about it last, to tell only what is new. */
  told: string
  /** In how many lists of open orders in a row it was missing. */
  missing: number
  /** Counts the times its trades were asked for. */
  asked: number
  /** Counts the times the exchange did not know it. */
  unknown: number
  timer: ReturnType<typeof setTimeout> | null
}

const ZERO = decimal(0)
/** Trades come a moment after the word that an order is over. */
const FILLS_AFTER_MS = [1_500, 4_000, 10_000]
/** Orders somebody placed elsewhere are looked up no faster than this. */
const LOOK_UP_EVERY_MS = 500
const LOOK_UP_AT_LEAST_EVERY_MS = 30_000
const LOOK_UPS_WAITING = 50
/** So often an exchange may not know an order it just told us about. */
const LOOK_UPS_EACH = 3
const KEPT_ORDERS = 1_000
/** How many places the price of several trades together gets. */
const PRICE_PLACES = 12

export const isOver = (state: AccountOrder['state'] | undefined): boolean =>
  state !== undefined && state !== 'open'

type Sum = { filled: Decimal; averagePrice: string; fee: AccountOrder['fee'] }

export function sumOf(fills: Iterable<Fill>): Sum | null {
  let filled = ZERO
  let worth = ZERO
  let paid = ZERO
  let currency: string | null = null
  for (const fill of fills) {
    const size = decimal(fill.size)
    filled = plus(filled, size)
    worth = plus(worth, multiply(size, decimal(fill.price)))
    if (fill.fee) {
      paid = plus(paid, decimal(fill.fee.amount))
      currency = fill.fee.currency
    }
  }
  if (compare(filled, ZERO) === 0) return null
  return {
    filled,
    averagePrice: writeDecimal(divide(worth, filled, PRICE_PLACES)),
    fee: currency === null ? null : { amount: writeDecimal(paid), currency },
  }
}

/** One order out of everything that is known about it. */
export function wholeOrder(
  news: OrderNews,
  market: Market,
  sum: Sum | null,
): AccountOrder {
  const size = coins(news.size ?? '0', market)
  const said = decimal(coins(news.filled ?? '0', market))
  const added = sum ? decimal(coins(writeDecimal(sum.filled), market)) : ZERO
  const filled = compare(added, said) > 0 ? added : said
  // One that closes a whole position may have no size at all.
  const isFull =
    compare(decimal(size), ZERO) > 0 && compare(filled, decimal(size)) >= 0
  const createdAt = news.createdAt ?? news.updatedAt ?? 0
  const { state = 'open', type = 'limit' } = news
  return {
    id: news.id,
    ownId: news.ownId ?? null,
    market,
    side: news.side,
    type,
    price: type === 'limit' ? (news.price ?? null) : null,
    trigger: news.trigger ?? null,
    otherTrigger: news.otherTrigger ?? null,
    reduceOnly: news.reduceOnly ?? false,
    wholePosition: news.wholePosition ?? false,
    size,
    filled: writeDecimal(filled),
    averagePrice: sum?.averagePrice ?? news.averagePrice ?? null,
    fee: sum?.fee ?? news.fee ?? null,
    // Its trades say so a moment before the exchange does.
    state: state === 'open' && isFull ? 'filled' : state,
    why: news.why ?? null,
    createdAt,
    updatedAt: news.updatedAt ?? createdAt,
  }
}

/** What is known about an order, with this added to it. */
export function addNews(known: OrderNews, news: OrderNews): OrderNews {
  const said = Object.entries(news).filter(([, value]) => value !== undefined)
  const added = { ...known, ...Object.fromEntries(said) } as OrderNews
  return {
    ...added,
    // Over is over, whatever arrives late.
    ...(isOver(known.state) ? { state: known.state, why: known.why } : {}),
    // An exchange forgets the trigger of an order once it went off, and may
    // call that the moment the order began.
    trigger: news.trigger ?? known.trigger,
    createdAt:
      known.createdAt === undefined
        ? news.createdAt
        : Math.min(known.createdAt, news.createdAt ?? Infinity),
    updatedAt: Math.max(known.updatedAt ?? 0, news.updatedAt ?? 0),
    // A list may be from the moment before a trade.
    filled:
      known.filled && news.filled && isMore(known.filled, news.filled)
        ? known.filled
        : added.filled,
  }
}

const isMore = (a: string, b: string): boolean =>
  compare(decimal(a), decimal(b)) > 0

export const coins = (size: string, market: Market): string =>
  writeDecimal(multiply(decimal(size), decimal(market.contractSize)))

export class OrderKeeper {
  private readonly kept = new Map<string, Kept>()
  /** Orders on their way out, by our id. What we know of them nobody says. */
  private readonly ours = new Map<string, Partial<OrderNews>>()
  private readonly lookingUp = new Set<string>()
  private looking = false
  private wake: (() => void) | null = null
  private hasList = false
  /** The next list is the first one after a time without a connection. */
  private isBack = false
  private stopped = false

  constructor(private readonly opts: OrderKeeperOptions) {}

  /** An order is about to leave. Its first word may come before its answer. */
  sending(order: OrderOut): void {
    this.ours.set(order.id, {
      ownId: order.id,
      type: order.type,
      price: order.type === 'limit' ? order.price : null,
      trigger: order.trigger,
      reduceOnly: order.reduceOnly,
      wholePosition: false,
      ...(order.isMoney ? {} : { size: order.size }),
    })
    if (this.ours.size > KEPT_ORDERS) forgetFirst(this.ours)
  }

  /** It was taken. Should its first word go by unheard, a list will miss it. */
  sent(id: string, order: OrderOut): void {
    if (this.kept.has(id)) return
    this.keep({
      id,
      marketId: order.market.id,
      side: order.side,
      ownId: order.id,
      state: 'open',
      createdAt: Date.now(),
    })
  }

  /** The connection is back, and something may have gone by unheard. */
  back(): void {
    this.isBack = true
  }

  takeOrders(all: Array<OrderNews>): void {
    for (const news of all) this.take(news)
  }

  /** All that is open now. */
  takeList(all: Array<OrderNews>): void {
    const listed = new Set(all.map(({ id }) => id))
    const isFirst = !this.hasList
    this.hasList = true
    for (const news of all) {
      if (isFirst && !this.kept.has(news.id)) {
        // What was open before anybody listened is not news.
        const kept = this.keep(news)
        const order = this.orderOf(kept)
        if (order) kept.told = wordsOf(order)
      } else this.take(news)
    }
    const patience = this.isBack ? 1 : 2
    this.isBack = false
    for (const [id, kept] of this.kept) {
      if (listed.has(id) || isOver(kept.news.state) || !kept.news.state) {
        kept.missing = 0
      } else if (++kept.missing >= patience) this.lookUp(id)
    }
  }

  takeFills(all: Array<Fill>, areOld = false): void {
    const touched = new Set<string>()
    for (const fill of all) {
      let kept = this.kept.get(fill.orderId)
      if (!kept) {
        if (areOld) continue
        kept = this.keep({
          id: fill.orderId,
          marketId: fill.marketId,
          side: fill.side,
          ...(fill.ownId === null ? {} : { ownId: fill.ownId }),
          updatedAt: fill.ts,
        })
      }
      if (kept.fills.has(fill.id)) continue
      kept.fills.set(fill.id, fill)
      kept.news.updatedAt = Math.max(kept.news.updatedAt ?? 0, fill.ts)
      touched.add(fill.orderId)
    }
    for (const id of touched) this.review(id)
  }

  stop(): void {
    this.stopped = true
    this.wake?.()
    for (const { timer } of this.kept.values()) if (timer) clearTimeout(timer)
    this.kept.clear()
    this.lookingUp.clear()
  }

  private take(news: OrderNews): void {
    if (!this.opts.market(news.marketId)) return
    this.keep(news)
    this.review(news.id)
  }

  /** Adds what this says to what is known. */
  private keep(news: OrderNews): Kept {
    const there = this.kept.get(news.id)
    const known = there?.news
    const ownId = news.ownId ?? known?.ownId
    const ours = ownId ? this.ours.get(ownId) : undefined
    const merged = addNews({ ...news, ...ours, ...known }, news)
    const kept: Kept = there ?? {
      news: merged,
      fills: new Map(),
      told: '',
      missing: 0,
      asked: 0,
      unknown: 0,
      timer: null,
    }
    kept.news = merged
    if (!there) {
      this.kept.set(news.id, kept)
      if (this.kept.size > KEPT_ORDERS) this.forget()
    }
    return kept
  }

  private orderOf(kept: Kept): AccountOrder | null {
    const market = this.opts.market(kept.news.marketId)
    return market && wholeOrder(kept.news, market, sumOf(kept.fills.values()))
  }

  private review(id: string): void {
    const kept = this.kept.get(id)
    if (!kept || this.stopped) return
    const isVague = kept.news.type === undefined || kept.news.size === undefined
    if (isVague && kept.unknown < LOOK_UPS_EACH) {
      this.lookUp(id)
      return
    }
    const order = this.orderOf(kept)
    if (!order) return
    if (this.waitsForFills(id, kept, order)) return
    const words = wordsOf(order)
    if (words === kept.told) return
    kept.told = words
    this.opts.say(order)
  }

  /** Whether trades are still to come that say what it filled at. */
  private waitsForFills(id: string, kept: Kept, order: AccountOrder): boolean {
    const { fills, market } = this.opts
    if (!fills) return false
    const of = market(kept.news.marketId) as Market
    const sum = sumOf(kept.fills.values())
    const added = decimal(sum ? coins(writeDecimal(sum.filled), of) : '0')
    if (compare(added, decimal(order.filled)) >= 0) {
      if (kept.timer) clearTimeout(kept.timer)
      kept.timer = null
      return false
    }
    if (kept.timer) return true
    const pause = FILLS_AFTER_MS.at(kept.asked)
    // Better an order without its price than none.
    if (pause === undefined) return false
    kept.timer = setTimeout(() => {
      kept.asked++
      const then = (): void => {
        kept.timer = null
        this.review(id)
      }
      fills().then((all) => {
        this.takeFills(
          all.filter(({ orderId }) => orderId === id),
          true,
        )
        then()
      }, then)
    }, pause)
    return true
  }

  // Orders nobody told us enough about

  private lookUp(id: string): void {
    if (this.lookingUp.has(id)) return
    this.lookingUp.add(id)
    if (this.lookingUp.size > LOOK_UPS_WAITING) forgetFirst(this.lookingUp)
    void this.lookUpAll()
  }

  /** One after the other, and slower while the exchange does not answer. */
  private async lookUpAll(): Promise<void> {
    if (this.looking) return
    this.looking = true
    let failed = 0
    for (const id of this.lookingUp) {
      if (this.stopped) return
      this.lookingUp.delete(id)
      const kept = this.kept.get(id)
      const market = kept && this.opts.market(kept.news.marketId)
      if (!kept || !market) continue
      try {
        const found = await this.opts.order(market, id)
        failed = 0
        kept.missing = 0
        if (found) this.take(found)
        else {
          kept.unknown++
          this.review(id)
        }
      } catch {
        failed++
        this.lookingUp.add(id)
      }
      await new Promise<void>((resolve) => {
        const pause = LOOK_UP_EVERY_MS * 2 ** failed
        const timer = setTimeout(
          resolve,
          Math.min(pause, LOOK_UP_AT_LEAST_EVERY_MS),
        )
        this.wake = () => {
          clearTimeout(timer)
          resolve()
        }
      })
    }
    this.looking = false
  }

  private forget(): void {
    for (const [id, { news, timer }] of this.kept) {
      if (!isOver(news.state) || timer) continue
      this.kept.delete(id)
      return
    }
    forgetFirst(this.kept)
  }
}

function forgetFirst(all: Map<string, unknown> | Set<string>): void {
  all.delete(all.keys().next().value as string)
}

/** Everything about an order but the moment. */
const wordsOf = ({ market, updatedAt: _, ...order }: AccountOrder): string =>
  JSON.stringify([market.id, order])
