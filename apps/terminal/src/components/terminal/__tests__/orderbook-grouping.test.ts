// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Auto grouping: which tick the order book pane picks for a given raw book.
 *
 * The rule has two halves and they pull against each other. "Largest tick that
 * still fills the rows" is what stops a dense book from rendering a ladder of
 * dust, and `MAX_AUTO_BAND_FRACTION` is what stops a book that reaches most of
 * the way to zero from quoting a price range nobody trades in. Both halves have
 * shipped as bugs, so both are pinned here.
 */
import { describe, expect, it } from 'bun:test'

import type { OrderBookLevel } from '@/hooks/use-orderbook-stream'
import { ORDERBOOK_METRIC_KEY } from '@/hooks/use-orderbook-metric'
import {
  TIER1_KEYS,
  domainForSyncKey,
  isBlocked,
} from '@/lib/sync/sync-domains'
import {
  MAX_AUTO_BAND_FRACTION,
  MAX_PREDICTION_TICK,
  addCumulative,
  computeAutoTickIndex,
  computeBookTickIndex,
  computePredictionTickOptions,
  computeTickOptions,
} from '@/components/terminal/orderbook-pane'

const ROWS = 13

/** A bid ladder descending from `best`, one level every `step`. */
function ladder(
  best: number,
  step: number,
  count: number,
): Array<OrderBookLevel> {
  return Array.from({ length: count }, (_, i) => ({
    price: best - i * step,
    size: 1,
  }))
}

describe('computeAutoTickIndex', () => {
  it('groups a dense book up to the coarsest tick that still fills the rows', () => {
    // 500 cent-spaced levels under $63k: plenty of room to coarsen.
    const options = computeTickOptions(0.01, 100_000)
    const index = computeAutoTickIndex(options, ladder(63_000, 0.01, 500), ROWS)
    expect(options[index]).toBeGreaterThan(0.01)
    // Every row lands on a distinct bucket.
    expect(options[index]).toBeLessThanOrEqual(5 / ROWS)
  })

  it('leaves a book with fewer raw levels than rows ungrouped', () => {
    const options = computeTickOptions(0.01, 100_000)
    expect(computeAutoTickIndex(options, ladder(63_000, 0.01, 5), ROWS)).toBe(0)
  })

  it('never spans more than MAX_AUTO_BAND_FRACTION of the price', () => {
    // A ladder that reaches nearly to zero — the shape a venue pushes for a
    // sub-cent coin whose entire book fits in one frame.
    const best = 0.000012
    const options = computeTickOptions(1e-8, 0.0001)
    const levels = ladder(best, 4e-8, 280)
    const tick = options[computeAutoTickIndex(options, levels, ROWS)]
    expect(tick * ROWS).toBeLessThanOrEqual(best * MAX_AUTO_BAND_FRACTION)
  })

  it('leaves a liquid book well clear of the band cap', () => {
    // BTC-scale books land two decades under the cap, so the guard added for
    // the degenerate case must not perturb them.
    const best = 63_000
    const options = computeTickOptions(0.01, 100_000)
    const tick =
      options[computeAutoTickIndex(options, ladder(best, 0.01, 500), ROWS)]
    expect(tick * ROWS).toBeLessThan(best * MAX_AUTO_BAND_FRACTION * 0.1)
  })

  it('falls back to the finest tick when every option overshoots the cap', () => {
    // Exchange tick alone already spans more than the cap allows.
    const options = [0.5, 1, 2]
    const levels = ladder(1, 0.5, 40)
    expect(computeAutoTickIndex(options, levels, ROWS)).toBe(0)
  })
})

describe('computeBookTickIndex', () => {
  const options = computeTickOptions(0.1, 49_000)
  const bids = ladder(49_500, 4, 400)
  const asks = (count: number, step: number): Array<OrderBookLevel> =>
    Array.from({ length: count }, (_, i) => ({
      price: 49_500.1 + i * step,
      size: 1,
    }))

  it('does not coarsen the step because the pane is short', () => {
    // Room for three rows a side is what a laptop leaves the default board.
    const book = { bids, asks: asks(400, 4) }
    const short = options[computeBookTickIndex(options, book, 3)]
    expect(short).toBe(options[computeBookTickIndex(options, book, 10)])
    expect(short).toBeLessThanOrEqual(1600 / 10)
  })

  it('fits the side that reaches less far', () => {
    const book = { bids, asks: asks(400, 1) }
    const step = options[computeBookTickIndex(options, book, 10)]
    expect(step).toBeLessThanOrEqual(400 / 9)
  })

  it('leaves a side with only a handful of levels out of it', () => {
    const wide = computeBookTickIndex(options, { bids, asks: asks(3, 1) }, 10)
    expect(wide).toBe(computeBookTickIndex(options, { bids, asks: [] }, 10))
    expect(options[wide]).toBeGreaterThan(0.1)
  })

  it('has nothing to fit in an empty book', () => {
    expect(computeBookTickIndex(options, { bids: [], asks: [] }, 10)).toBe(0)
  })
})

/**
 * The size/value switch. Value mode is not a formatting change: Total, the
 * depth bars and the pressure footer all read the cumulative, so the cumulative
 * has to be the running sum of whatever the middle column shows.
 */
describe('addCumulative', () => {
  const levels: Array<OrderBookLevel> = [
    { price: 100, size: 2 },
    { price: 99, size: 3 },
  ]

  it('cumulates base size by default', () => {
    expect(addCumulative(levels)).toEqual([
      { price: 100, size: 2, amount: 2, cumulative: 2 },
      { price: 99, size: 3, amount: 3, cumulative: 5 },
    ])
  })

  it('cumulates quote notional in value mode', () => {
    expect(addCumulative(levels, 'value')).toEqual([
      { price: 100, size: 2, amount: 200, cumulative: 200 },
      { price: 99, size: 3, amount: 297, cumulative: 497 },
    ])
  })

  it('leaves the raw size on the row in either mode', () => {
    // The row keeps its OrderBookLevel identity — value mode changes what is
    // displayed and cumulated, not what the level is.
    expect(addCumulative(levels, 'value').map((r) => r.size)).toEqual([2, 3])
  })
})

/**
 * The switch is a stored preference, not per-pane state, and the wiring that
 * makes it one is a single entry in a set nobody edits when adding a book
 * feature. Pin it: without the tier-1 registration the key persists locally and
 * then silently fails to follow a signed-in user to their other device.
 */
describe('the metric preference', () => {
  it('is a synced tier-1 preference', () => {
    expect(TIER1_KEYS.has(ORDERBOOK_METRIC_KEY)).toBe(true)
    expect(domainForSyncKey(ORDERBOOK_METRIC_KEY)).toBe('preferences')
  })

  it('is never blocked from sync', () => {
    expect(isBlocked(ORDERBOOK_METRIC_KEY)).toBe(false)
  })
})

/**
 * The ladder a probability gets instead.
 *
 * Two properties matter and both were bugs before: the ceiling (the general
 * ladder offered 20c and 50c buckets on a 0..1 instrument, which is two rows
 * of book) and the independence from price (a decided contract publishes one
 * side only, so a ladder derived from the best bid vanished on every leg an
 * event had already settled).
 */
describe('computePredictionTickOptions', () => {
  it('stops at the prediction cap rather than walking up to the dollar', () => {
    const options = computePredictionTickOptions(0.001)
    expect(options).toEqual([0.001, 0.002, 0.005, 0.01, 0.02, 0.05])
    expect(Math.max(...options)).toBeLessThanOrEqual(MAX_PREDICTION_TICK)
  })

  it('starts at the venue tick, never below it', () => {
    expect(computePredictionTickOptions(0.01)).toEqual([0.01, 0.02, 0.05])
  })

  it('builds clean decimals, not float drift', () => {
    // 5 * 10 ** -3 is 0.005000000000000001 before the rounding pass.
    for (const tick of computePredictionTickOptions(0.001)) {
      expect(Number(tick.toPrecision(2))).toBe(tick)
    }
  })

  it('answers without a price, so a one-sided book still gets a selector', () => {
    // The asks-only book of a 0.1c long shot has no best bid to derive from.
    expect(computePredictionTickOptions(0.001).length).toBeGreaterThan(0)
  })

  it('falls back to the venue tick when it is already coarser than the cap', () => {
    expect(computePredictionTickOptions(0.1)).toEqual([0.1])
  })

  it('refuses a tick it cannot build a ladder from', () => {
    expect(computePredictionTickOptions(0)).toEqual([])
    expect(computePredictionTickOptions(Number.NaN)).toEqual([])
  })
})
