// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a moment is among the candles of a chart, and what the price did
 * since. Pure, so it can be checked against real candles.
 */
export type Bar = { ts: number; open: number; close: number }

export type Written = {
  /** The candle it was written in. */
  index: number
  price: number
  /** In percent. Null when a candle is too long to say what the price was. */
  since: number | null
}

const HOUR = 3_600_000

export function writtenAt(
  bars: ReadonlyArray<Bar>,
  at: number,
  now: number,
): Written | null {
  const last = bars.at(-1)
  if (!last || at < bars[0].ts) return null
  let low = 0
  let high = bars.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (bars[middle].ts <= at) low = middle
    else high = middle - 1
  }
  const bar = bars[low]
  const next = bars.at(low + 1)
  const end = next?.ts ?? Math.max(now, at)
  // A venue that stopped sending says nothing about this moment.
  const step = bars.length > 1 ? bars[1].ts - bars[0].ts : HOUR
  if (!next && at > bar.ts + step * 2) return null
  // The nearer end of the candle: half a candle off at the very most.
  const price = at - bar.ts < end - at ? bar.open : bar.close
  return {
    index: low,
    price,
    since: step <= HOUR && price > 0 ? (last.close / price - 1) * 100 : null,
  }
}
