// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What can be put beside the pair on the chart, for the letters typed and the
 * kind chosen. Every offer names the venue its candles come from: the chart's
 * own wherever it has the pair.
 */
import { useCallback, useDeferredValue, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { marketServesClass } from '@pairlens/shared/market-ref'
import type { PredictionEventSummary } from '@pairlens/shared/instrument-types'
import type { InstrumentClass } from '@pairlens/shared/market-ref'

import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import type { PredictionRunner } from '@/lib/predictions/race'
import {
  ASSET_CLASS_FILTER_FOR,
  crossClassPairFor,
  instrumentToPairEntry,
} from '@/components/pair-picker/pair-picker-data'
import { usePairSearchData } from '@/components/pair-picker/pair-search-results'
import { isSearchInFlight } from '@/components/pair-picker/search-progress'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { compareSeriesId } from '@/hooks/use-chart-terminal-state'
import { useInstrumentSearch } from '@/hooks/use-instrument-search'
import { useMarketInstruments } from '@/hooks/use-market-instruments'
import { usePredictionEventContext } from '@/hooks/use-prediction-event'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { getSymbolListings } from '@/lib/instruments/local-index'
import { useLocalIndexVersion } from '@/lib/instruments/use-local-index'
import {
  classFromSymbolShape,
  entryToInstrumentRef,
} from '@/lib/market-ref/entry'
import { resolveMarketRefOrNull, venueClassOf } from '@/lib/market-ref/resolve'
import { normalizePairKey } from '@/lib/pairs'
import { predictionEntryFor } from '@/lib/predictions/pin'
import { byProbability, runnerPrice } from '@/lib/predictions/race'
import { credentialMarketFor } from '@/lib/venues/credential-alias'
import { useWatchlistsStore } from '@/stores/watchlists-store'

/** The kinds with a list of their own to look through. */
export const LISTED_KINDS = ['spot', 'perp', 'stocks'] as const
export type CompareKind = 'all' | (typeof LISTED_KINDS)[number]

export type CompareOffer = {
  /** Its series on the chart, once it is there. */
  id: string
  pairKey: string
  market: string
  cls: InstrumentClass
  entry: PairEntry
  /** An answer to the question on the chart, and its chance from 0 to 1. */
  answer?: { label: string; chance: number | null }
}

export type OfferGroup = {
  id: string
  /** Nothing over a list that is the only one. */
  label: string | null
  offers: Array<CompareOffer>
}

const MAX_RECENT = 5
const MAX_ANSWERS = 8
const MAX_POPULAR = 14
const MAX_FOUND = 40

export function useCompareOffers({
  pairKey,
  market,
  query,
  kind,
}: {
  pairKey: string
  market: string
  query: string
  kind: CompareKind
}) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  const watched = useWatchlistsStore((s) => s.allSymbolsSet)
  const indexVersion = useLocalIndexVersion()

  /** Only what somebody here can draw. */
  const kinds = useMemo(
    () =>
      LISTED_KINDS.filter((cls) =>
        markets.some(
          (venue) =>
            !venue.desktopOnly && marketServesClass(venue.assetClasses, cls),
        ),
      ),
    [markets],
  )

  const own =
    venueClassOf(markets.find((venue) => venue.value === market)) ??
    classFromSymbolShape(pairKey)
  // What a token, a collection or a chance is held against is a coin.
  const home = LISTED_KINDS.find((cls) => cls === own) ?? 'spot'
  const listed = kind === 'all' ? home : kind

  const text = query.trim()
  const asked = useDeferredValue(text)
  const list = useMarketInstruments({
    assetClass: ASSET_CLASS_FILTER_FOR[listed],
    q: kind !== 'all' && asked ? asked : undefined,
  })
  const everywhere = kind === 'all' ? query : ''
  const { showResults, recentEntries } = usePairSearchData(everywhere, watched)
  const search = useInstrumentSearch(everywhere)
  const { event, runners } = usePredictionEventContext(pairKey, market)

  const offerOf = useCallback(
    (entry: PairEntry): CompareOffer | null => {
      const listings = getSymbolListings(entry.symbol)
      const wanted = entryToInstrumentRef(entry)
      // Beside a spot pair of OKX stands the perp of OKX, which is a venue of
      // its own here but signs with the same key.
      const house = credentialMarketFor(market)
      const sameHouse = markets.find(
        (venue) =>
          credentialMarketFor(venue.value) === house &&
          marketServesClass(venue.assetClasses, wanted.cls),
      )
      const ref = resolveMarketRefOrNull(wanted, {
        markets,
        preferred: sameHouse?.value ?? market,
        listedOn: listings
          ? [...listings.local, ...listings.snapshot]
          : undefined,
      })
      // Nobody here has candles for it, or it is what is on the chart.
      if (!ref || normalizePairKey(ref.id) === normalizePairKey(pairKey)) {
        return null
      }
      const line = { pairKey: ref.id, market: ref.market }
      return { ...line, id: compareSeriesId(line), cls: ref.cls, entry }
    },
    // indexVersion: another build of the index knows other venues.
    [markets, market, pairKey, indexVersion],
  )

  const groups = useMemo<Array<OfferGroup>>(() => {
    const taken = new Set<string>()
    const group = (
      id: string,
      label: string | null,
      offers: Array<CompareOffer | null>,
      most: number,
    ): Array<OfferGroup> => {
      const fresh = offers
        .filter((offer): offer is CompareOffer => {
          if (!offer || taken.has(offer.id)) return false
          taken.add(offer.id)
          return true
        })
        .slice(0, most)
      return fresh.length > 0 ? [{ id, label, offers: fresh }] : []
    }
    const inList = list.items.map((item) =>
      offerOf(instrumentToPairEntry(item)),
    )
    if (kind !== 'all') return group(kind, null, inList, Infinity)
    if (text) return group('found', null, showResults.map(offerOf), MAX_FOUND)

    const known = new Map(
      list.items.map((item) => [item.symbol, instrumentToPairEntry(item)]),
    )
    const other = crossClassPairFor({ cls: own, id: pairKey }, known)
    return [
      ...group(
        'answers',
        t('chart.compare.sameQuestion'),
        event
          ? byProbability(runners)
              .filter(({ yes }) => yes.pairKey !== pairKey)
              .map((runner) => answerOffer(event, runner, market))
          : [],
        MAX_ANSWERS,
      ),
      ...(other
        ? group(
            'other-class',
            t('pairPicker.otherClass', {
              cls: t(assetClassVisual(other.cls).labelKey),
            }),
            [offerOf(other.entry)],
            1,
          )
        : []),
      ...group(
        'recent',
        t('search.recent'),
        recentEntries.map(offerOf),
        MAX_RECENT,
      ),
      ...group('popular', t('pairPicker.popular'), inList, MAX_POPULAR),
    ]
  }, [
    list.items,
    kind,
    text,
    showResults,
    recentEntries,
    event,
    runners,
    offerOf,
    own,
    pairKey,
    market,
    t,
  ])

  const searching =
    kind === 'all' && text
      ? isSearchInFlight({
          hasQuery: true,
          isSearchActive: search.isSearchActive,
          hasSearchProvider: search.sources.length > 0,
          searchFetching: search.isFetching,
          searchPending: search.isPending,
          catalogLoading: list.isLoading,
          hasLocalResults: search.hasLocalResults,
        })
      : list.isLoading || asked !== text

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list
  /** The next page of a list that was scrolled to its end. */
  const more = useCallback(() => {
    if (kind !== 'all' && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage()
    }
  }, [kind, hasNextPage, isFetchingNextPage, fetchNextPage])

  return { groups, kinds, searching, more }
}

/** Another answer to the question on the chart, on the venue that asks it. */
function answerOffer(
  event: PredictionEventSummary,
  runner: PredictionRunner,
  market: string,
): CompareOffer {
  const { yes, label } = runner
  const line = { pairKey: yes.pairKey, market }
  return {
    ...line,
    id: compareSeriesId(line),
    cls: 'prediction',
    answer: { label, chance: runnerPrice(runner) },
    entry: {
      ...predictionEntryFor(market, event, runner.market, yes.label),
      id: yes.pairKey,
      symbol: yes.pairKey,
      base: yes.pairKey,
      quote: '',
      assetClass: 'prediction',
      categories: [],
      rank: 0,
    },
  }
}
