// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** From what was typed, or what you follow, to something to ask about. */
import { normalizeInstrumentId } from '@pairlens/shared/market-ref'
import type { Instrument } from '@pairlens/shared/instrument-types'
import type { InstrumentRef } from '@pairlens/shared/market-ref'
import type { AskAbout, AskInstrument } from '@/lib/research/ask'
import type { ResearchSubject } from '@/lib/research/subject'
import type { WatchlistsState } from '@pairlens/persistence'
import { searchLocalInstruments } from '@/lib/instruments/local-index'
import { entryToMarketRef } from '@/lib/market-ref/entry'
import { askKey } from '@/lib/research/ask'
import { knownName } from '@/lib/research/evidence'
import { baseOf } from '@/lib/research/subject'
import { lookupNftCollection } from '@/stores/nft-directory-store'
import { lookupPredictionEvent } from '@/stores/prediction-directory-store'
import { lookupDisplayToken } from '@/stores/token-directory-store'
import { readWatchlistEntry } from '@/stores/watchlists-store'

type VenueFor = (assetClass?: string) => string

/** A group bigger than this says nothing about any of its members. */
export const MOST_MEMBERS = 24

export function fromInstrument(
  inst: Instrument,
  venueFor: VenueFor,
): AskInstrument {
  if (inst.kind === 'prediction') {
    const market = inst.market.toLowerCase()
    return {
      // The question is about the event. The outcome is what has a price.
      ref: {
        cls: 'prediction',
        market,
        id: normalizeInstrumentId('prediction', inst.eventId ?? inst.symbol),
        leg: inst.symbol,
      },
      name: inst.eventTitle ?? inst.name,
    }
  }
  const ref = entryToMarketRef(inst, venueFor(inst.assetClass))
  return {
    ref,
    name:
      knownName(ref) ??
      (inst.kind === 'token' ? inst.base : inst.name || inst.base),
    ...(inst.kind === 'nft-collection' && inst.imageUrl
      ? { iconUrl: inst.imageUrl }
      : {}),
  }
}

/** A stored row, by the name it had when it was put there. */
export function fromRef(
  { cls, market, id }: InstrumentRef,
  venueFor: VenueFor,
): AskInstrument | null {
  const ref: ResearchSubject = { cls, market: market ?? venueFor(cls), id }
  const known = knownName(ref)
  if (known) return { ref, name: known }
  if (cls === 'nft') {
    const entry = lookupNftCollection(ref.market, id)
    return entry && { ref, name: entry.name, iconUrl: entry.imageUrl }
  }
  if (cls === 'prediction') {
    const entry = lookupPredictionEvent(id)
    return (
      entry && {
        ref: {
          ...ref,
          id: entry.eventId,
          ...(entry.leader ? { leg: entry.leader.pairKey } : {}),
        },
        name: entry.title,
      }
    )
  }
  const token = lookupDisplayToken(ref.market, baseOf(ref))
  return token && { ref, name: token.symbol }
}

/** Everything is priced in USDC, and who types it asks about USDC. */
export function onlyPricedIn({ base, quote }: Instrument, typed: string) {
  const wanted = typed.trim().toLowerCase()
  return (
    quote.toLowerCase().startsWith(wanted) &&
    !base.toLowerCase().includes(wanted)
  )
}

const sameThing = (about: AskInstrument) =>
  askKey({
    about: { kind: 'one', ...about },
    question: 'own',
    where: 'terminal',
  })

/** One row per thing: Bitcoin is not asked about once per quote currency. */
export function onlyOnce(
  found: ReadonlyArray<AskInstrument>,
  most: number,
): Array<AskInstrument> {
  const seen = new Set<string>()
  const once: Array<AskInstrument> = []
  for (const one of found) {
    const key = sameThing(one)
    if (seen.has(key)) continue
    seen.add(key)
    once.push(one)
    if (once.length === most) break
  }
  return once
}

/** The lists that can be asked about as a whole, the open one first. */
export function followedGroups(
  { lists, activeListId }: WatchlistsState,
  venueFor: VenueFor,
): Array<Extract<AskAbout, { kind: 'group' }>> {
  return [...lists]
    .sort(
      (a, b) => Number(b.id === activeListId) - Number(a.id === activeListId),
    )
    .map(({ name, symbols }) => ({
      kind: 'group' as const,
      name,
      members: onlyOnce(
        symbols.flatMap(
          (entry) => fromRef(readWatchlistEntry(entry), venueFor) ?? [],
        ),
        MOST_MEMBERS,
      ),
    }))
    .filter(({ members }) => members.length > 1)
}

/**
 * The one thing a whole question names by its ticker: "Is SOL done falling?"
 * is about SOL. With two of them, or none, it is about its words.
 */
export function namedIn(
  words: string,
  venueFor: VenueFor,
): AskInstrument | null {
  const named = onlyOnce(
    [
      ...words.matchAll(
        /(?:^|[^\p{L}\p{N}])\$?(\p{Lu}[\p{Lu}\p{N}]{1,9})(?![\p{L}\p{N}])/gu,
      ),
    ].flatMap(([, ticker]) => {
      const [first] = searchLocalInstruments(ticker, 1).items
      return first?.base.toUpperCase() === ticker
        ? [fromInstrument(first, venueFor)]
        : []
    }),
    2,
  )
  return named.length === 1 ? named[0] : null
}
