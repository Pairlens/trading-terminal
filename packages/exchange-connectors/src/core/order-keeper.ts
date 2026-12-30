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
  /** All trades of one order. See `AccountFile.fillsOf`. */
  fillsOf?: (market: Market, id: string) => Promise<Array<Fill>>
  /** See `AccountFile.linksLater`. */
  linksLater?: boolean
  /** See `AccountFile.became`. `order` finds out what became of one then. */
  follows?: boolean
  /** See `AccountFile.forgets`. */
  forgets?: boolean
  /** How long an order nobody knows may turn out to be one we do. */
  holdMs?: number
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

/** An order nobody knows, until it is clear where it came from. */
type Held = {
  news: Array<[OrderNews, Array<Fill>]>
  timer: ReturnType<typeof setTimeout>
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
const HOLD_MS = 2_000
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
  let isMixed = false
  for (const fill of fills) {
    const size = decimal(fill.size)
    filled = plus(filled, size)
    worth = plus(worth, multiply(size, decimal(fill.price)))
    if (fill.fee) {
      paid = plus(paid, decimal(fill.fee.amount))
      isMixed ||= currency !== null && currency !== fill.fee.currency
      currency = fill.fee.currency
    }
  }
  if (compare(filled, ZERO) === 0) return null
  return {
    filled,
    averagePrice: writeDecimal(divide(worth, filled, PRICE_PLACES)),
    // Some of one coin and some of another are no amount of either.
    fee:
      currency === null || isMixed
        ? null
        : { amount: writeDecimal(paid), currency },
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
  // Trades that are only part of it do not beat an order that says it all.
  const isAll = compare(added, said) >= 0
  const trades = isAll || !news.averagePrice ? sum : null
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
    paired: news.paired ?? false,
    reduceOnly: news.reduceOnly ?? false,
    wholePosition: news.wholePosition ?? false,
    // One for so much money is as big as what it bought.
    size: compare(decimal(size), ZERO) > 0 ? size : writeDecimal(filled),
    filled: writeDecimal(filled),
    averagePrice: trades?.averagePrice ?? news.averagePrice ?? null,
    fee:
      trades?.fee ??
      news.fee ??
      (news.quoteFee
        ? { amount: news.quoteFee, currency: market.quote }
        : null),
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

/**
 * The order somebody placed, told as the one it became when its trigger went
 * off. What it was then called and how it began is not what it was.
 */
export const asFirst = (
  { ownId: _, trigger: __, ...now }: OrderNews,
  id: string,
): OrderNews => ({ ...now, id, nowId: now.nowId ?? now.id })

/** Numbers of orders begin again on every market of some exchanges. */
const placeOf = (marketId: string, id: string): string => `${marketId} ${id}`

/** One list out of several that may tell of the same order. */
export function joinNews(all: Array<OrderNews>): Array<OrderNews> {
  const firsts = new Map<string, string>()
  for (const { id, nowId, marketId } of all) {
    if (nowId && nowId !== id) firsts.set(placeOf(marketId, nowId), id)
  }
  const found = new Map<string, OrderNews>()
  for (const news of all) {
    const first = firsts.get(placeOf(news.marketId, news.id))
    const each = first === undefined ? news : asFirst(news, first)
    const place = placeOf(each.marketId, each.id)
    const known = found.get(place)
    found.set(place, known ? addNews(known, each) : each)
  }
  return [...found.values()]
}

/** The trades of each order. */
export function fillsOf(fills: Array<Fill>): (news: OrderNews) => Array<Fill> {
  const found = new Map<string, Array<Fill>>()
  for (const fill of fills) {
    const place = placeOf(fill.marketId, fill.orderId)
    const there = found.get(place)
    if (there) there.push(fill)
    else found.set(place, [fill])
  }
  return ({ marketId, id }) => found.get(placeOf(marketId, id)) ?? []
}

const isMore = (a: string, b: string): boolean =>
  compare(decimal(a), decimal(b)) > 0

export const coins = (size: string, market: Market): string =>
  writeDecimal(multiply(decimal(size), decimal(market.contractSize)))

export class OrderKeeper {
  /** By market and number. */
  private readonly kept = new Map<string, Kept>()
  /** Orders on their way out, by our id. What we know of them nobody says. */
  private readonly ours = new Map<string, Partial<OrderNews>>()
  /** The number an order began with, by the place of what it became. */
  private readonly firsts = new Map<string, string>()
  private readonly held = new Map<string, Held>()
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
      otherTrigger: order.otherTrigger,
      reduceOnly: order.reduceOnly,
      wholePosition: false,
      ...(order.isMoney ? {} : { size: order.size }),
    })
    if (this.ours.size > KEPT_ORDERS) forgetFirst(this.ours)
  }

  /** It was taken. Should its first word go by unheard, a list will miss it. */
  sent(id: string, order: OrderOut): void {
    const marketId = order.market.id
    if (this.kept.has(placeOf(marketId, id))) return
    this.keep({
      id,
      marketId,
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

  /** With the trades that were told of in the same breath. */
  takeOrders(all: Array<OrderNews>, fills: Array<Fill> = []): void {
    const tradesOf = fillsOf(fills)
    for (const news of all) this.take(news, tradesOf(news), true)
  }

  /** All that is open now. */
  takeList(all: Array<OrderNews>): void {
    const listed = new Set<string>()
    const isFirst = !this.hasList
    this.hasList = true
    for (const each of joinNews(all)) {
      const news = this.nameOf(each)
      const place = placeOf(news.marketId, news.id)
      listed.add(place)
      if (isFirst && !this.kept.has(place) && !this.held.has(place)) {
        // What was open before anybody listened is not news.
        const kept = this.keep(news)
        const order = this.orderOf(kept)
        if (order) kept.told = wordsOf(order)
      } else this.take(news)
    }
    const patience = this.isBack ? 1 : 2
    this.isBack = false
    for (const [place, kept] of this.kept) {
      if (listed.has(place) || isOver(kept.news.state) || !kept.news.state) {
        kept.missing = 0
      } else if (++kept.missing >= patience) this.lookUp(place)
    }
  }

  takeFills(all: Array<Fill>, areOld = false): void {
    const touched = new Set<string>()
    for (const fill of all) {
      const place = placeOf(fill.marketId, fill.orderId)
      let kept = this.kept.get(place)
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
      if (addFill(kept, fill)) touched.add(place)
    }
    for (const place of touched) this.review(place)
  }

  stop(): void {
    this.stopped = true
    this.wake?.()
    for (const { timer } of this.kept.values()) if (timer) clearTimeout(timer)
    for (const { timer } of this.held.values()) clearTimeout(timer)
    this.kept.clear()
    this.held.clear()
    this.lookingUp.clear()
  }

  private take(
    said: OrderNews,
    fills: Array<Fill> = [],
    mayHold = false,
  ): void {
    if (!this.opts.market(said.marketId)) return
    const news = this.nameOf(said)
    const place = placeOf(news.marketId, news.id)
    const held = this.held.get(place)
    if (held) {
      held.news.push([news, fills])
      return
    }
    if (mayHold && this.mayBeAnother(place, news)) {
      this.hold(place, [news, fills])
      return
    }
    const waited = this.withOwnIdOf(place, news)
    if (waited) {
      this.link(waited, news.id)
      this.take(news, fills)
      return
    }
    const kept = this.keep(news)
    for (const fill of fills) addFill(kept, fill)
    if (news.nowId && news.nowId !== news.id) this.link(news, news.nowId)
    this.review(place)
    // Its trigger went off, and nobody says what it became.
    if (this.opts.follows && !news.state && !news.nowId) this.lookUp(place)
  }

  // Orders that go on under another number

  /** The same news, about the number the order began with. */
  private nameOf(news: OrderNews): OrderNews {
    const first = this.firsts.get(placeOf(news.marketId, news.id))
    return first === undefined ? news : asFirst(news, first)
  }

  /** What was heard of `nowId` was about this order. */
  private link({ marketId, id }: OrderNews, nowId: string): void {
    const now = placeOf(marketId, nowId)
    if (this.firsts.has(now)) return
    this.firsts.set(now, id)
    if (this.firsts.size > KEPT_ORDERS) forgetFirst(this.firsts)
    const kept = this.kept.get(placeOf(marketId, id)) as Kept
    const held = this.held.get(now)
    if (held) {
      clearTimeout(held.timer)
      this.held.delete(now)
      for (const [news, fills] of held.news) {
        kept.news = addNews(kept.news, asFirst(news, id))
        for (const fill of fills) addFill(kept, fill)
      }
    }
    const other = this.kept.get(now)
    if (other) {
      if (other.timer) clearTimeout(other.timer)
      this.kept.delete(now)
      kept.news = addNews(kept.news, asFirst(other.news, id))
      for (const fill of other.fills.values()) addFill(kept, fill)
    }
  }

  /** Whether this could be what became of an order that waited for a trigger. */
  private mayBeAnother(place: string, news: OrderNews): boolean {
    if (!this.opts.linksLater || this.kept.has(place)) return false
    if (news.trigger || news.nowId) return false
    const isOurs = news.ownId !== undefined && this.ours.has(news.ownId ?? '')
    for (const { news: other } of this.kept.values()) {
      if (
        other.trigger &&
        other.marketId === news.marketId &&
        other.side === news.side &&
        !isOver(other.state) &&
        // One we placed goes by our id, and could only have kept that.
        (!isOurs || other.ownId === news.ownId)
      ) {
        return true
      }
    }
    return false
  }

  /**
   * One that waits for a trigger under this very id of ours. An id is one
   * order's alone, so this is what became of it.
   */
  private withOwnIdOf(place: string, news: OrderNews): OrderNews | null {
    if (!news.ownId || news.trigger || this.kept.has(place)) return null
    for (const { news: other } of this.kept.values()) {
      if (
        other.trigger &&
        other.ownId === news.ownId &&
        other.marketId === news.marketId &&
        !isOver(other.state)
      ) {
        return other
      }
    }
    return null
  }

  private hold(place: string, first: Held['news'][number]): void {
    const timer = setTimeout(() => {
      const held = this.held.get(place)
      this.held.delete(place)
      // Nobody said so, then it is an order like any other.
      for (const [news, fills] of held?.news ?? []) this.take(news, fills)
    }, this.opts.holdMs ?? HOLD_MS)
    this.held.set(place, { news: [first], timer })
  }

  /** Adds what this says to what is known. */
  private keep(news: OrderNews): Kept {
    const place = placeOf(news.marketId, news.id)
    const there = this.kept.get(place)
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
      this.kept.set(place, kept)
      if (this.kept.size > KEPT_ORDERS) this.forget()
    }
    return kept
  }

  private orderOf(kept: Kept): AccountOrder | null {
    const market = this.opts.market(kept.news.marketId)
    return market && wholeOrder(kept.news, market, sumOf(kept.fills.values()))
  }

  private review(place: string): void {
    const kept = this.kept.get(place)
    if (!kept || this.stopped) return
    const isVague = kept.news.type === undefined || kept.news.size === undefined
    if (isVague && kept.unknown < LOOK_UPS_EACH) {
      this.lookUp(place)
      return
    }
    const order = this.orderOf(kept)
    if (!order) return
    if (this.waitsForFills(place, kept, order)) return
    const words = wordsOf(order)
    if (words !== kept.told) {
      kept.told = words
      this.opts.say(order)
    }
    this.askWhatItCost(place, kept, order)
  }

  /** An order that is over, and nobody said the fee. Told again with it. */
  private askWhatItCost(place: string, kept: Kept, order: AccountOrder): void {
    const { fillsOf } = this.opts
    if (!fillsOf || !isOver(order.state) || order.fee || kept.timer) return
    if (compare(decimal(order.filled), ZERO) === 0) return
    const pause = FILLS_AFTER_MS.at(kept.asked)
    if (pause === undefined) return
    const { id, nowId = id } = kept.news
    kept.timer = setTimeout(() => {
      kept.asked++
      const then = (all: Array<Fill>): void => {
        kept.timer = null
        const [sum, known] = [sumOf(all), sumOf(kept.fills.values())]
        // The whole of it, and not next to what is there: a trade may go by one
        // number in a message and by another in a list.
        if (sum && (!known || compare(sum.filled, known.filled) >= 0)) {
          kept.fills = new Map(all.map((fill) => [fill.id, fill]))
        }
        this.review(place)
      }
      fillsOf(order.market, nowId).then(then, () => then([]))
    }, pause)
  }

  /** Whether trades are still to come that say what it filled at. */
  private waitsForFills(
    place: string,
    kept: Kept,
    order: AccountOrder,
  ): boolean {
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
    const { id } = kept.news
    kept.timer = setTimeout(() => {
      kept.asked++
      const then = (): void => {
        kept.timer = null
        this.review(place)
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

  private lookUp(place: string): void {
    if (this.lookingUp.has(place)) return
    this.lookingUp.add(place)
    if (this.lookingUp.size > LOOK_UPS_WAITING) forgetFirst(this.lookingUp)
    void this.lookUpAll()
  }

  /** One after the other, and slower while the exchange does not answer. */
  private async lookUpAll(): Promise<void> {
    if (this.looking) return
    this.looking = true
    let failed = 0
    for (const place of this.lookingUp) {
      if (this.stopped) return
      this.lookingUp.delete(place)
      const kept = this.kept.get(place)
      const market = kept && this.opts.market(kept.news.marketId)
      if (!kept || !market) continue
      try {
        const found = await this.opts.order(market, kept.news.id)
        const wasMissing = kept.missing > 0
        failed = 0
        kept.missing = 0
        if (found) this.take(found)
        else {
          kept.unknown++
          // It was open, is not any more, and did not trade lately.
          if (this.opts.forgets && wasMissing) {
            kept.news = addNews(kept.news, {
              ...kept.news,
              state: 'cancelled',
              updatedAt: Date.now(),
            })
          }
          this.review(place)
        }
      } catch {
        failed++
        this.lookingUp.add(place)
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
    for (const [place, { news, timer }] of this.kept) {
      if (!isOver(news.state) || timer) continue
      this.kept.delete(place)
      return
    }
    forgetFirst(this.kept)
  }
}

/** Whether it was new. One that says what it cost beats one that does not. */
function addFill(kept: Kept, fill: Fill): boolean {
  const known = kept.fills.get(fill.id)
  if (known && (known.fee || !fill.fee)) return false
  kept.fills.set(fill.id, fill)
  kept.news.updatedAt = Math.max(kept.news.updatedAt ?? 0, fill.ts)
  return true
}

function forgetFirst(all: Map<string, unknown> | Set<string>): void {
  all.delete(all.keys().next().value as string)
}

/** Everything about an order but the moment. */
const wordsOf = ({ market, updatedAt: _, ...order }: AccountOrder): string =>
  JSON.stringify([market.id, order])
