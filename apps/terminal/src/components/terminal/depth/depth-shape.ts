// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The two shapes of a market depth panel, as arithmetic.
 *
 * Buyers climb to the left of the middle, sellers to the right, each step as
 * high as everything waiting between the middle and that price. Both sides
 * share one scale: the whole point is seeing which one is taller.
 */

export type Level = { price: number; size: number }

/** One step: from this price outward, `total` is waiting. */
export type Step = { price: number; total: number }

export type Depth = {
  mid: number
  /** How far the picture reaches on each side of the middle. */
  reach: number
  bids: Array<Step>
  asks: Array<Step>
  /** Everything waiting on each side, within reach. */
  bidTotal: number
  askTotal: number
}

/** The picture is this wide and this tall, whatever the panel measures. */
export const W = 1000
export const H = 100
/** Air above the tallest side, so it does not touch the title. */
const HEADROOM = 1.06

function stack(levels: Array<Level>, within: (price: number) => boolean) {
  const steps: Array<Step> = []
  let total = 0
  for (const { price, size } of levels) {
    if (!within(price)) break
    total += size
    steps.push({ price, total })
  }
  return { steps, total }
}

/**
 * Best level first on both sides, the way every book arrives.
 *
 * Venues send uneven books (400 bids, 50 asks), which would draw one side
 * across the whole panel, so the shorter side sets the reach. Never past its
 * last level: a flat edge would claim that nobody waits further out, when all
 * we know is that the venue stopped telling. And never more than 2% of the
 * price, where most levels are stale.
 */
export function depthOf(bids: Array<Level>, asks: Array<Level>): Depth | null {
  const bestBid = bids[0]?.price
  const bestAsk = asks[0]?.price
  if (bestBid === undefined || bestAsk === undefined) return null
  const mid = (bestBid + bestAsk) / 2
  const told = Math.min(
    mid - bids[bids.length - 1].price,
    asks[asks.length - 1].price - mid,
    mid * 0.02,
  )
  // One level each at the same price still needs a width.
  const reach = told > 0 ? told : mid * 0.002
  const buy = stack(bids, (price) => price >= mid - reach)
  const sell = stack(asks, (price) => price <= mid + reach)
  return {
    mid,
    reach,
    bids: buy.steps,
    asks: sell.steps,
    bidTotal: buy.total,
    askTotal: sell.total,
  }
}

const round = (value: number) => Math.round(value * 100) / 100

/** Where a price stands, 0 at the left edge and `W` at the right one. */
export function xOf(depth: Depth, price: number): number {
  return ((price - (depth.mid - depth.reach)) / (depth.reach * 2)) * W
}

export function priceAt(depth: Depth, x: number): number {
  return depth.mid - depth.reach + (x / W) * depth.reach * 2
}

/** One side as a closed path. Empty when nobody waits there. */
export function pathOf(depth: Depth, side: 'bid' | 'ask'): string {
  const steps = side === 'bid' ? depth.bids : depth.asks
  if (steps.length === 0) return ''
  const top = Math.max(depth.bidTotal, depth.askTotal) * HEADROOM
  const y = (total: number) => round(H - (total / top) * H)
  const line = steps
    .map(({ price, total }) => `H${round(xOf(depth, price))}V${y(total)}`)
    .join('')
  return `M${round(xOf(depth, steps[0].price))} ${H}${line}H${side === 'bid' ? 0 : W}V${H}z`
}

/** What waits between the middle and a price: null between the best two. */
export function waitingAt(
  depth: Depth,
  price: number,
): { side: 'bid' | 'ask'; total: number } | null {
  const side = price < depth.mid ? 'bid' : 'ask'
  const steps = side === 'bid' ? depth.bids : depth.asks
  let total = 0
  for (const step of steps) {
    if (side === 'bid' ? step.price < price : step.price > price) break
    total = step.total
  }
  return total > 0 ? { side, total } : null
}
