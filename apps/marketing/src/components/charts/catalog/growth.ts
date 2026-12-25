// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// A made-up price that is five hundred times higher at the end, for the four
// ways to count on /charts/chart-types. On anything calmer they look the same.
import { MINUTE, last } from '../market'
import type { ChartBar, PriceScaleMode } from '@pairlens/fast-financial-charts'

export const GROWTH = 'UP-USD'
const BARS = 150
const START = 100
const TIMES = 500

export function growth(): Array<ChartBar> {
  const end = last().ts
  const at = (index: number) => {
    const share = index / (BARS - 1)
    const wave = 0.32 * Math.sin(index / 7) + 0.12 * Math.sin(index / 2.3)
    return START * Math.exp(share * Math.log(TIMES) + wave * (1 - share))
  }
  return Array.from({ length: BARS }, (_, index) => {
    const open = at(Math.max(0, index - 1))
    const close = at(index)
    return {
      ts: end - (BARS - 1 - index) * MINUTE,
      open,
      high: Math.max(open, close) * 1.03,
      low: Math.min(open, close) * 0.97,
      close,
      volume: 0,
    }
  })
}

/** What stands next to the lines of each scale, from low to high. */
export function marksOf(
  mode: PriceScaleMode,
  { low, high }: { low: number; high: number },
): Array<{ price: number; label: string }> {
  const dollars = (price: number) =>
    `$${Math.round(price).toLocaleString('en')}`
  if (mode === 'logarithmic')
    return [100, 1_000, 10_000]
      .filter((price) => price > low && price < high)
      .map((price) => ({ price, label: dollars(price) }))
  return [0.25, 0.5, 0.75].map((share) => {
    const price = Math.round((share * high) / 1000) * 1000
    const times = price / START
    const label = {
      normal: dollars(price),
      percentage: `+${Math.round((times - 1) * 100).toLocaleString('en')}%`,
      indexedTo100: Math.round(times * 100).toLocaleString('en'),
    }[mode]
    return { price, label }
  })
}
