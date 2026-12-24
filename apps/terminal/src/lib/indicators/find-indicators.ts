// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Finding an indicator by typing. Its name first, then its code, then the kind
 * it belongs to: "band" answers with Bollinger Bands and, below it, with the
 * channels that live in the same drawer.
 */
import type { IndicatorCatalogEntry } from './indicator-catalog'

/** What people reach for, so a tie goes to the one they meant. */
const POPULAR = new Set<string>([
  'EMA',
  'SMA',
  'RSI',
  'MACD',
  'BollingerBands',
  'VWAP',
  'ATR',
  'Stochastic',
  'SuperTrend',
  'Ichimoku',
  'Volume',
  'OBV',
])

export type NamedIndicator = {
  entry: IndicatorCatalogEntry
  name: string
  /** The name of its kind, translated. */
  kind: string
}

function score(item: NamedIndicator, needle: string): number {
  const name = item.name.toLowerCase()
  const code = item.entry.type.startsWith('custom:')
    ? name
    : item.entry.type.toLowerCase()
  if (code === needle) return 9
  if (name.startsWith(needle) || code.startsWith(needle)) return 7
  if (name.split(/[\s/-]+/).some((word) => word.startsWith(needle))) return 5
  if (name.includes(needle) || code.includes(needle)) return 3
  if (item.kind.toLowerCase().includes(needle)) return 1
  return 0
}

export function findIndicators(
  items: ReadonlyArray<NamedIndicator>,
  query: string,
): Array<NamedIndicator> {
  const needle = query.trim().toLowerCase()
  if (!needle) return [...items]
  return items
    .map((item) => ({ item, points: score(item, needle) }))
    .filter(({ points }) => points > 0)
    .sort(
      (a, b) =>
        b.points - a.points ||
        Number(POPULAR.has(b.item.entry.type)) -
          Number(POPULAR.has(a.item.entry.type)) ||
        (needle.length > 1 ? a.item.name.length - b.item.name.length : 0),
    )
    .map(({ item }) => item)
}
