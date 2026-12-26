// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a report is about: one instrument, and what kind of thing it is. */
import {
  INSTRUMENT_CLASSES,
  marketServesClass,
  normalizeInstrumentClass,
  normalizeInstrumentId,
} from '@pairlens/shared/market-ref'

import type { InstrumentClass, MarketRef } from '@pairlens/shared/market-ref'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import { refOnScreen } from '@/lib/assistant-core/screen-context'
import { classFromSymbolShape } from '@/lib/market-ref/entry'

export type ResearchSubject = MarketRef & {
  /**
   * The outcome that has a chart and a book. Only on a prediction, whose `id`
   * is the event with all of its outcomes.
   */
  leg?: string
}

export type SubjectInput = {
  market?: string
  pair?: string
  assetClass?: string
}

/**
 * The instrument that was named, or the one on screen.
 *
 * What it is decides everything after it (what gets read, what gets searched,
 * how the report is laid out), so it is worked out in the order of who knows
 * best: the page it is open on, what the model was told, what its venue lists,
 * and only then how the name is spelled.
 */
export function findSubject(
  deps: Pick<AssistantDeps, 'registry' | 'getFocus' | 'getMarketData'>,
  input: SubjectInput,
): ResearchSubject | null {
  const screen = refOnScreen(deps)
  const focus = deps.getFocus()
  const named = input.pair?.trim() ?? ''
  const market = input.market?.trim().toLowerCase() ?? ''

  const same = (id: string | undefined) =>
    id !== undefined && id.toUpperCase() === named.toUpperCase()
  if (
    screen &&
    (market === '' || market === screen.market) &&
    (named === '' || same(screen.id) || same(focus.pair))
  )
    return screen.cls === 'prediction' && focus.pair
      ? { ...screen, leg: focus.pair }
      : screen

  const id = named || focus.pair
  if (!id) return null
  const venues = deps.getMarketData()?.availableMarkets ?? []
  const classesOf = (venue: string) =>
    venues.find(({ marketId }) => marketId === venue)?.assetClasses ?? []

  const asked = normalizeInstrumentClass(input.assetClass)
  const spelled = classFromSymbolShape(id)
  const cls: InstrumentClass =
    asked ??
    (market === '' || marketServesClass(classesOf(market), spelled)
      ? spelled
      : (normalizeInstrumentClass(classesOf(market)[0]) ?? spelled))

  // A stock asked about from a crypto chart is not on that chart's venue.
  const nearby = screen?.market ?? focus.market?.toLowerCase() ?? ''
  const venue =
    market ||
    (nearby && marketServesClass(classesOf(nearby), cls)
      ? nearby
      : (venues.find(({ assetClasses }) =>
          marketServesClass(assetClasses ?? [], cls),
        )?.marketId ??
        (nearby || 'okx')))
  return { cls, market: venue, id: normalizeInstrumentId(cls, id) }
}

/** The part of an id in front of its quote: BTC, NVDA, a token's address. */
export function baseOf({ cls, id }: MarketRef): string {
  if (cls === 'stocks' || cls === 'prediction' || cls === 'nft') return id
  // An address, or a name with a dash in it: only the last part is the quote.
  return cls === 'dex' || cls === 'memecoin'
    ? id.replace(/-[^-]*$/, '')
    : id.split('-')[0]
}

/** What a collection is priced in on each chain. Ethereum's coin on the rest. */
const CHAIN_COIN: Record<string, string> = { solana: 'SOL', polygon: 'POL' }

/** What a price is counted in. A pair names it, the rest have one. */
export function priceUnit({ cls, market, id }: MarketRef): string {
  if (cls === 'nft') return CHAIN_COIN[market] ?? 'ETH'
  const quote =
    cls === 'spot' || cls === 'perp' ? (id.split('-')[1] ?? 'USD') : 'USD'
  if (/USD/.test(quote)) return '$'
  return { EUR: '€', GBP: '£' }[quote] ?? quote
}

/** For the model and for the input of the tool. */
export const RESEARCH_CLASSES = INSTRUMENT_CLASSES
