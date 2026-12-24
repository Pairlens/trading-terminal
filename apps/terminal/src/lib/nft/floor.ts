// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A collection's floor over time, as a chart and as two moves.
 *
 * A provider writes a point when the floor changes, not once a day, so the raw
 * series cannot be drawn point after point: three busy days would take half of
 * the picture and three quiet weeks would vanish. Here it becomes one value per
 * day, carrying the last known one through the days nothing moved.
 */
import type { NftPricePoint, NftPriceSeries } from '@pairlens/shared/nft-types'

const DAY = 86_400_000

/** What a card and the hero draw, in days. */
export const FLOOR_DAYS = 90

export type FloorDay = { timestampMs: number; price: number }

/** A tracked floor, or the average fill where the provider only has a tape. */
function priceOf(point: NftPricePoint): number | undefined {
  return point.floorPrice ?? point.averagePrice ?? point.close
}

function known(
  series: NftPriceSeries | null | undefined,
): Array<{ timestampMs: number; price: number }> {
  const points: Array<{ timestampMs: number; price: number }> = []
  for (const point of series?.points ?? []) {
    const price = priceOf(point)
    if (price === undefined || !Number.isFinite(price) || price <= 0) continue
    points.push({ timestampMs: point.timestampMs, price })
  }
  return points.sort((a, b) => a.timestampMs - b.timestampMs)
}

/**
 * One value per day, oldest first, ending on `current` where there is one.
 *
 * Starts at the first day anything is known, so a collection three weeks old
 * draws three weeks. Empty when there are not two days to draw a line between.
 */
export function floorByDay(
  series: NftPriceSeries | null | undefined,
  now: number,
  current?: number,
  days = FLOOR_DAYS,
): Array<FloorDay> {
  const points = known(series)
  if (points.length === 0) return []
  const out: Array<FloorDay> = []
  let next = 0
  let price: number | undefined
  for (let ago = days - 1; ago >= 0; ago--) {
    const at = now - ago * DAY
    while (next < points.length && points[next].timestampMs <= at) {
      price = points[next].price
      next++
    }
    if (price !== undefined) out.push({ timestampMs: at, price })
  }
  const last = out[out.length - 1]
  // The ranking's own floor is fresher than the history, and it is the number
  // printed beside the chart. A line must not end anywhere else.
  if (last && series?.basis === 'floor' && current && current > 0) {
    out[out.length - 1] = { ...last, price: current }
  }
  return out.length > 1 ? out : []
}

/** From the first day to the last, as a fraction. */
export function moveOver(days: ReadonlyArray<FloorDay>): number | undefined {
  const first = days[0]
  const last = days[days.length - 1]
  if (!first || !last || first === last) return undefined
  return (last.price - first.price) / first.price
}

/**
 * The move over the last 24 hours, read from the history.
 *
 * Only from a tracked floor. Two days of average fills differ because
 * different tokens sold, and calling that a move of the floor would be
 * inventing one. A floor nobody touched since yesterday answers zero.
 */
export function moveToday(
  series: NftPriceSeries | null | undefined,
  now: number,
  current?: number,
): number | undefined {
  if (series?.basis !== 'floor') return undefined
  const points = known(series)
  const before = points.filter((point) => point.timestampMs <= now - DAY).at(-1)
  const today = current && current > 0 ? current : points.at(-1)?.price
  if (!before || today === undefined) return undefined
  return (today - before.price) / before.price
}
