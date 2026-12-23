// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The instruments open as tabs in the top bar.
 *
 * Not the recents list, although it is seeded from it. Recents reorder
 * themselves on every visit, which is right for a history and wrong for tabs:
 * a tab that jumps to the front the moment you click it is a tab you can never
 * find twice. So this list keeps its own order. Opening something new adds it
 * at the end, opening something already here changes nothing but its venue, and
 * only closing takes one away.
 *
 * Pure functions over serialized market refs, so the order can be tested
 * without a browser.
 */
import { formatMarketRef, parseMarketRef } from '@pairlens/shared/market-ref'
import type { MarketRef } from '@pairlens/shared/market-ref'

export const INSTRUMENT_TABS_KEY = 'terminal.instrumentTabs'

/** Past this the oldest tab you are not looking at makes room. */
export const INSTRUMENT_TABS_LIMIT = 8

/** The same instrument on another venue is the same tab. */
export function sameInstrument(a: MarketRef, b: MarketRef): boolean {
  return a.cls === b.cls && a.id === b.id
}

export function readTabs(stored: ReadonlyArray<string>): Array<MarketRef> {
  return stored.flatMap((entry) => parseMarketRef(entry) ?? [])
}

/** The list with `ref` open in it. Returns the same array when nothing moved. */
export function openTab(
  stored: Array<string>,
  ref: MarketRef,
  limit = INSTRUMENT_TABS_LIMIT,
): Array<string> {
  const key = formatMarketRef(ref)
  if (stored.includes(key)) return stored
  const tabs = readTabs(stored)
  const at = tabs.findIndex((tab) => sameInstrument(tab, ref))
  if (at >= 0)
    return tabs.map((tab, i) => (i === at ? key : formatMarketRef(tab)))
  return [...tabs.map(formatMarketRef), key].slice(-limit)
}

/** The list without `ref`, and where to go when it was the one on screen. */
export function closeTab(
  stored: Array<string>,
  ref: MarketRef,
): { tabs: Array<string>; next: MarketRef | null } {
  const tabs = readTabs(stored)
  const at = tabs.findIndex((tab) => sameInstrument(tab, ref))
  if (at < 0) return { tabs: stored, next: null }
  const rest = tabs.filter((_, i) => i !== at)
  return {
    tabs: rest.map(formatMarketRef),
    // The one that slides into the gap, like a browser. The last tab falls
    // back to the one before it.
    next: rest[at] ?? rest[at - 1] ?? null,
  }
}

/** What a device that never had tabs starts with: where it was, newest last. */
export function seedTabs(
  recents: ReadonlyArray<{
    cls: MarketRef['cls']
    market?: string
    id: string
  }>,
  count = 4,
): Array<string> {
  return recents
    .slice(0, count)
    .flatMap((r) =>
      r.market ? [formatMarketRef({ ...r, market: r.market })] : [],
    )
    .reverse()
}
