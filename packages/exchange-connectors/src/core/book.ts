// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * One order book, kept from what an exchange says about it. It notices when a
 * message is missing and says so, because a book with a hole in it looks just
 * like a right one.
 */

import type { BookNews, BookStream } from '../format'
import type { Book, Level } from '../types'

/**
 * How often in a row the best bid may stand at or above the best ask. One such
 * moment can be the exchange telling a trade in two messages. More of them mean
 * that a level was missed and will never go away.
 */
const CROSSED_AT_MOST = 5

export type Taken =
  /** It is in, or it was old news. */
  | 'in'
  /** There is no whole book yet that it could change. */
  | 'early'
  /** Something is missing. The book has to be asked for again. */
  | 'gap'

/** The place of a price, or where it would go, in levels with the best first. */
function placeOf(levels: Array<Level>, price: number, falling: boolean) {
  let low = 0
  let high = levels.length
  while (low < high) {
    const middle = (low + high) >> 1
    const there = levels[middle][0]
    if (falling ? there > price : there < price) low = middle + 1
    else high = middle
  }
  return low
}

function change(
  levels: Array<Level>,
  changes: Array<Level>,
  falling: boolean,
): void {
  for (const [price, size] of changes) {
    const at = placeOf(levels, price, falling)
    const there = at < levels.length && levels[at][0] === price
    if (size > 0) levels.splice(at, there ? 1 : 0, [price, size])
    else if (there) levels.splice(at, 1)
  }
}

function drop(levels: Array<Level>, places: Array<number>): void {
  // From the back, so that the places before it still count.
  for (const place of [...places].sort((a, b) => b - a)) levels.splice(place, 1)
}

export class BookKeeper {
  private bids: Array<Level> = []
  private asks: Array<Level> = []
  private loaded = false
  private ts = 0
  private seq: number | null = null
  /** The whole book was asked for, so the first change may overlap with it. */
  private overlaps = false
  private crossed = 0

  constructor(
    private readonly rule: Pick<BookStream, 'keep' | 'checksum' | 'whole'> = {},
  ) {}

  get ready(): boolean {
    return this.loaded
  }

  reset(): void {
    this.bids = []
    this.asks = []
    this.loaded = false
    this.seq = null
    this.overlaps = false
    this.crossed = 0
  }

  take(news: BookNews): Taken {
    if (news.whole) {
      this.reset()
      change(this.bids, news.bids, true)
      change(this.asks, news.asks, false)
      this.loaded = true
      this.seq = news.seq ?? null
      this.overlaps = this.rule.whole !== undefined
      return this.settle(news)
    }
    if (!this.loaded) return 'early'
    if (news.seq !== undefined && this.seq !== null) {
      const next =
        news.after !== undefined
          ? news.after === this.seq
          : news.from !== undefined
            ? news.from <= this.seq + 1 && news.seq > this.seq
            : news.seq > this.seq
      if (!next) {
        if (news.seq <= this.seq) return 'in'
        const joins =
          this.overlaps && news.from !== undefined && news.from <= this.seq + 1
        if (!joins) return 'gap'
      }
      this.overlaps = false
    }
    if (news.seq !== undefined) this.seq = news.seq
    if (news.gone) {
      const [bids, asks] = news.gone
      if (
        bids.some((place) => place >= this.bids.length) ||
        asks.some((place) => place >= this.asks.length)
      ) {
        return 'gap'
      }
      drop(this.bids, bids)
      drop(this.asks, asks)
    }
    change(this.bids, news.bids, true)
    change(this.asks, news.asks, false)
    return this.settle(news)
  }

  /**
   * A copy of the list. The levels in it are not copied: a level that changes
   * becomes a new one, so nothing changes under whoever holds this.
   */
  top(levels: number): Book {
    return {
      bids: this.bids.slice(0, levels),
      asks: this.asks.slice(0, levels),
      ts: this.ts,
    }
  }

  private settle(news: BookNews): Taken {
    const { keep, checksum } = this.rule
    if (keep !== undefined) {
      this.bids.length = Math.min(this.bids.length, keep)
      this.asks.length = Math.min(this.asks.length, keep)
    }
    this.ts = news.ts ?? Date.now()
    if (
      checksum &&
      news.checksum !== undefined &&
      checksum({ bids: this.bids, asks: this.asks }) !== news.checksum
    ) {
      return 'gap'
    }
    const isCrossed =
      this.bids.length > 0 &&
      this.asks.length > 0 &&
      this.bids[0][0] >= this.asks[0][0]
    this.crossed = isCrossed ? this.crossed + 1 : 0
    return this.crossed > CROSSED_AT_MOST ? 'gap' : 'in'
  }
}
