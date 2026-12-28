// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A floor that moved: how many sales are behind it. */
import type { VerdictTone } from '@/lib/memecoins/verdict'

/** Under this a floor is what one person asked, not what people pay. */
const FEW_SALES = 6
const MOVED = 0.02

export function judgeFloor(
  sales: number | undefined,
  change: number | null,
): VerdictTone {
  if (sales === undefined) return 'unknown'
  return sales < FEW_SALES && Math.abs(change ?? 0) >= MOVED ? 'one' : 'none'
}

export type PricePoint<T extends string> = {
  id: T
  price: number
  /** From the left, in per cent. */
  left: number
}

/** Prices on one line, cheapest first. */
export function pricePoints<T extends string>(
  prices: ReadonlyArray<readonly [id: T, price: number | null | undefined]>,
): Array<PricePoint<T>> {
  const known = prices
    .flatMap(([id, price]) => (price && price > 0 ? [{ id, price }] : []))
    .sort((a, b) => a.price - b.price)
  const low = known[0]?.price ?? 0
  const span = (known.at(-1)?.price ?? 0) - low
  return known.map((point) => ({
    ...point,
    left: span > 0 ? ((point.price - low) / span) * 100 : 50,
  }))
}
