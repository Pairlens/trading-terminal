// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a report names, and where each of it opens: on the exchange in use when
 * that lists it, on one that does when not. What no exchange here has stays a
 * word, because a press that leads nowhere is worse than none.
 */
import { createContext, useContext, useMemo } from 'react'

import type { AskAbout, AskInstrument } from '@/lib/research/ask'
import type { ResearchReport } from '@/lib/research/report'
import type { MarketRefContext } from '@/lib/market-ref/resolve'
import type { NameReader, Thing } from '@/lib/research/names'
import { useLocalIndexVersion } from '@/lib/instruments/use-local-index'
import { resolveVenueForClass } from '@/lib/market-ref/resolve'
import { useMarketRefContext } from '@/lib/market-ref/use-market-ref'
import { coinAt } from '@/lib/market-ref/where-it-trades'
import { nameReader, thingsIn } from '@/lib/research/names'

export type Names = {
  /** Takes a sentence apart. */
  read: NameReader
  /** What can be opened, by the key of its name. */
  known: ReadonlyMap<string, AskInstrument>
}

export const NamesContext = createContext<Names | null>(null)

/** Null where nothing can be pressed: on paper, and outside of a report. */
export const useNames = (): Names | null => useContext(NamesContext)

function opensAt(
  { is, member, name, symbol }: Thing,
  context: MarketRefContext,
): AskInstrument | null {
  if (member) return member
  if (is === 'stock') {
    const market = resolveVenueForClass('stocks', context)
    return market ? { ref: { cls: 'stocks', market, id: symbol }, name } : null
  }
  const at = coinAt(symbol, context)
  return at
    ? { ref: { cls: 'spot', market: at.market, id: at.pair }, name }
    : null
}

/** The same names are the same answer, however much is written around them. */
const saidBy = (things: ReadonlyArray<Thing>): string =>
  things
    .map(({ key, name, together }) => `${key}${together ? '*' : ''}${name}`)
    .join('|')

export function useReportNames(
  report: ResearchReport | undefined,
  about: AskAbout,
  finished: boolean,
): Names | null {
  const context = useMarketRefContext()
  const listed = useLocalIndexVersion()
  const found = useMemo(
    () => (report ? thingsIn(report, about, finished) : []),
    [report, about, finished],
  )
  // While it is written this runs for every handful of words, and every
  // sentence on the page reads it. So only another answer is a new one.
  const said = saidBy(found)
  const things = useMemo(() => found, [said])
  return useMemo(() => {
    const known = new Map<string, AskInstrument>()
    for (const thing of things) {
      const at = opensAt(thing, context)
      if (at) known.set(thing.key, at)
    }
    if (known.size === 0) return null
    return {
      known,
      read: nameReader(things.filter(({ key }) => known.has(key))),
    }
    // `listed` because the list of who has what is not state of React.
  }, [things, context, listed])
}
