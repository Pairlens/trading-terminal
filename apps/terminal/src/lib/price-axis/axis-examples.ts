// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the axis would say at the last price, for each thing it can show.
 *
 * A menu that says "Percentage" leaves you guessing. One that says "+12.40%"
 * beside it does not.
 */
import { visibleBarRange } from '@pairlens/fast-financial-charts'
import type { Chart } from '@pairlens/fast-financial-charts/types'
import type { CapScale } from '@/lib/market-cap/cap-scale'
import type { AxisReading } from './price-axis'
import { formatMove } from '@/lib/format-move'
import { chartText } from '@/lib/market-cap/chart-text'

export type AxisExamples = Partial<Record<AxisReading, string>>

export function axisExamples({
  last,
  first,
  prediction,
  cap,
}: {
  last: number | undefined
  /** The first close on screen: what percentages are counted from. */
  first: number | undefined
  prediction: boolean
  cap: CapScale | null
}): AxisExamples {
  if (last === undefined) return {}
  const examples: AxisExamples = {
    price: chartText({ prediction, cap: null }).value(last),
  }
  if (cap) examples.marketCap = chartText({ prediction, cap }).value(last)
  if (first) {
    examples.percent = formatMove((last / first - 1) * 100)
    examples.index = ((last / first) * 100).toFixed(2)
  }
  return examples
}

/** The two prices of it, read off a chart as it is now. */
export function pricesOnScreen(chart: Chart | null): {
  last: number | undefined
  first: number | undefined
} {
  const bars = chart?.data() ?? []
  const viewport = chart?.getSnapshot().viewport
  const start = viewport ? visibleBarRange(viewport, bars.length).start : 0
  return { last: bars.at(-1)?.close, first: bars[start]?.close }
}
