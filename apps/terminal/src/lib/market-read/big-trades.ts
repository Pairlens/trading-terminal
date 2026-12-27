// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The large trades of every venue, as one list.
 *
 * An exchange reports a market order as the pile of small fills it became: a
 * 1.5 million dollar buy arrives as sixty prints in the same instant, none of
 * them large. So fills are put back together first, and only then measured.
 *
 * Pure and mutable on purpose: a busy pair prints thousands of times a minute
 * over five sockets, and this is what stands between them and React.
 */
import type { Trade } from '@pairlens/market-engine/types'

export type BigTrade = {
  id: string
  market: string
  side: 'buy' | 'sell'
  /** Average over the fills it came in. */
  price: number
  /** What changed hands, in dollars. */
  notional: number
  /** When its first fill printed. */
  ts: number
}

/** Fills of one order land within this of each other. */
export const FILL_GAP_MS = 100

/** How far back an exchange's trades are kept. */
export const BIG_TRADE_WINDOW_MS = 45 * 60_000

/** The sizes worth asking for, in dollars. */
export const TRADE_SIZES = [
  500, 1_000, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000,
  1_000_000,
] as const

/** A quiet pair never fills this; it is the ceiling for a very busy one. */
const MAX_KEPT = 3_000

type OpenOrder = BigTrade & { base: number; paid: number; lastTs: number }

export class BigTradeTape {
  private readonly closed: Array<BigTrade> = []
  private readonly open = new Map<string, OpenOrder>()
  /** Ids already counted, per venue, so a resubscribe is not a second order. */
  private readonly seen = new Map<string, Set<string>>()

  /** Nothing smaller than this is ever kept. */
  constructor(private readonly floor: number = TRADE_SIZES[0]) {}

  add(
    market: string,
    trades: ReadonlyArray<Trade>,
    worth: {
      /** Base units in one contract, for the venues that trade contracts. */
      contractSize?: number
      /** Dollars in one unit of what the pair is priced in. */
      rate?: number
    } = {},
  ): void {
    const { contractSize = 1, rate = 1 } = worth
    const seen = this.seenAt(market)
    const fresh = trades
      .filter(
        (trade) =>
          !seen.has(trade.id) &&
          trade.price > 0 &&
          trade.size > 0 &&
          Number.isFinite(trade.ts),
      )
      .sort((a, b) => a.ts - b.ts)
    for (const trade of fresh) {
      seen.add(trade.id)
      const base = trade.size * contractSize
      const current = this.open.get(market)
      if (
        current &&
        current.side === trade.side &&
        trade.ts - current.lastTs <= FILL_GAP_MS
      ) {
        current.base += base
        current.paid += base * trade.price
        current.notional += base * trade.price * rate
        current.price = current.paid / current.base
        current.lastTs = Math.max(current.lastTs, trade.ts)
        continue
      }
      this.close(market)
      this.open.set(market, {
        id: `${market}:${trade.id}`,
        market,
        side: trade.side,
        price: trade.price,
        notional: base * trade.price * rate,
        ts: trade.ts,
        base,
        paid: base * trade.price,
        lastTs: trade.ts,
      })
    }
  }

  /** Newest first, the orders still being filled among them. */
  read(atLeast: number, now: number): Array<BigTrade> {
    const since = now - BIG_TRADE_WINDOW_MS
    this.forget(since)
    const live = [...this.open.values()].map(whole)
    return [...this.closed, ...live]
      .filter((trade) => trade.notional >= atLeast && trade.ts >= since)
      .sort((a, b) => b.ts - a.ts)
  }

  private close(market: string): void {
    const done = this.open.get(market)
    this.open.delete(market)
    if (!done || done.notional < this.floor) return
    this.closed.push(whole(done))
    if (this.closed.length > MAX_KEPT) this.closed.shift()
  }

  private forget(since: number): void {
    let old = 0
    while (old < this.closed.length && this.closed[old].ts < since) old++
    if (old > 0) this.closed.splice(0, old)
  }

  private seenAt(market: string): Set<string> {
    let seen = this.seen.get(market)
    if (!seen) {
      seen = new Set()
      this.seen.set(market, seen)
    }
    // Ids only repeat right after a resubscribe, so the newest few are enough.
    if (seen.size > 4_000) {
      const keep = [...seen].slice(-2_000)
      seen.clear()
      for (const id of keep) seen.add(id)
    }
    return seen
  }
}

/** The trade itself, without what it took to put it together. */
function whole({ id, market, side, price, notional, ts }: OpenOrder): BigTrade {
  return { id, market, side, price, notional, ts }
}

export type TradeFlow = { bought: number; sold: number; net: number }

export function flowOf(trades: ReadonlyArray<BigTrade>): TradeFlow {
  let bought = 0
  let sold = 0
  for (const trade of trades) {
    if (trade.side === 'buy') bought += trade.notional
    else sold += trade.notional
  }
  return { bought, sold, net: bought - sold }
}

/**
 * What counts as large here, before anybody says otherwise: about one part in
 * ten thousand of what the pair trades in a day. That is 25,000 dollars on
 * BTC and 500 on a coin nobody has heard of.
 */
export function sizeFor(dayVolume: number | null | undefined): number {
  if (!dayVolume || !(dayVolume > 0)) return 10_000
  const wanted = dayVolume / 10_000
  let best: number = TRADE_SIZES[0]
  for (const size of TRADE_SIZES) {
    if (Math.abs(Math.log(size / wanted)) < Math.abs(Math.log(best / wanted)))
      best = size
  }
  return best
}
