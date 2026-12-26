// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The phone's search: markets first, and from the second letter on also the
 * places of the app, the venues and the indicators.
 *
 * What is on the device shows at once and grows its best match into a card.
 * Chains and prediction venues answer later and only ever ADD rows under it,
 * under their own name. The last line says who is still being asked and who
 * did not answer, so the list itself never has to.
 *
 * "Nothing has that name" is a claim about everybody, and it is only made once
 * everybody has answered: the naive `results.length === 0` said it on the way
 * to finding them, the most reported bug this screen ever had.
 *
 * The search order is the desktop's: `usePairSearchData` is the same hook. The
 * phone adds the venue, because one is always in focus (`use-pair-routing.ts`).
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Repeat, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { useKeyboardInset } from '../lib/use-keyboard-inset'
import { VENUE_KIND_CLASS, venueKindOf } from '../lib/venue-kind'
import { useMobileActions, useMobileFocus } from '../mobile-focus-context'
import { PickerSheet, usePickerMotion } from '../primitives/picker-sheet'
import { PRESS } from '../primitives/press'
import { flyToChip } from './search/fly-to-chip'
import {
  PairCard,
  PairRow,
  RowsWaiting,
  ThingCard,
  ThingRow,
  foundPair,
} from './search/search-rows'
import { SearchAsk, SearchSeek } from './search/search-seek'
import { GRID_PLACES, ThingFace, useSearchThings } from './search/search-things'
import { useGlide } from './search/use-glide'
import { useLateBelow } from './search/use-late-below'
import { useOpenThing } from './search/use-open-thing'
import { usePairRouting } from './search/use-pair-routing'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { TFunction } from 'i18next'
import type { FormEvent, MouseEvent, ReactNode } from 'react'
import type { MobileOverlay } from '../mobile-focus-context'
import type { VenueKind } from '../lib/venue-kind'
import type { FoundPair } from './search/search-rows'
import type { Place, SearchThing } from './search/search-things'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import {
  SourceLogo,
  useSourceNames,
} from '@/components/omni-search/search-sources'
import { SearchTail, tailState } from '@/components/omni-search/search-tail'
import { useSearchPrices } from '@/components/omni-search/use-search-prices'
import {
  ASSET_CLASS_FILTER_FOR,
  crossClassPairFor,
  instrumentToPairEntry,
  pinSelectedEntry,
} from '@/components/pair-picker/pair-picker-data'
import { usePairSearchData } from '@/components/pair-picker/pair-search-results'
import { isSearchInFlight } from '@/components/pair-picker/search-progress'
import { SnapshotAgeFooter } from '@/components/pair-picker/snapshot-age-footer'
import { useInstrumentSearch } from '@/hooks/use-instrument-search'
import { useMarketInstruments } from '@/hooks/use-market-instruments'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { usePairDisplayLabel } from '@/hooks/use-prediction-pair'
import { track } from '@/lib/analytics-events'
import { assetClassIcon } from '@/lib/asset-class/icons'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { haptic } from '@/lib/haptics'
import {
  entryToInstrumentRef,
  entryToMarketRef,
  isEntryWatched,
} from '@/lib/market-ref/entry'
import { useMarketData } from '@/lib/market-data-provider'
import { usePairlens } from '@/lib/pairlens-provider'
import { useRecentPairs } from '@/lib/recent-tickers'
import { askAssistant } from '@/stores/assistant-store'
import { useWatchlistsStore } from '@/stores/watchlists-store'

type PairPickerScreenProps = {
  overlay: Extract<MobileOverlay, { kind: 'pairPicker' }>
  onClose: () => void
}

const KINDS: Array<{ id: VenueKind; labelKey: string }> = [
  { id: 'cex', labelKey: 'mobile.pickers.filterCex' },
  { id: 'dex', labelKey: 'mobile.pickers.filterDex' },
  { id: 'equities', labelKey: 'mobile.pickers.filterEquities' },
  { id: 'prediction', labelKey: 'mobile.pickers.filterPredictions' },
  { id: 'futures', labelKey: 'mobile.pickers.filterFutures' },
]

const MAX_RESULTS = 24
const MAX_PER_SOURCE = 8
const MAX_RECENT = 5
/** Long enough to see what was found before it opens by itself. */
const EAGER_MS = 560

/** Six letters stand as big as the word Search does; more letters, smaller. */
const fieldSize = (length: number) =>
  Math.max(30, Math.min(68, (68 * 6.2) / Math.max(6.2, length)))

/** The same market can come from two lists. It stands where it came first. */
function once(...lists: Array<Array<FoundPair>>): Array<FoundPair> {
  const seen = new Set<string>()
  return lists.flat().filter(({ id }) => !seen.has(id) && seen.add(id))
}

export default memo(function PairPickerScreen({
  overlay,
  onClose,
}: PairPickerScreenProps) {
  const { t } = useTranslation()
  const { focusedPair, focusedInstrument, focusedClass, focusedVenue } =
    useMobileFocus()
  const { setActiveTab, setFocusedPair, setFocusedVenue } = useMobileActions()
  const motion = usePickerMotion(onClose, overlay)
  const { close, isClosing } = motion
  const keyboard = useKeyboardInset(true)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const [query, setQueryState] = useState('')
  const [kind, setKind] = useState<VenueKind | null>(null)
  // "Open the first one found" was pressed. It was about those letters.
  const [eager, setEager] = useState(false)
  const setQuery = (next: string) => {
    setQueryState(next)
    setEager(false)
  }
  const words = query.trim()

  const watchedSymbols = useWatchlistsStore((s) => s.allSymbolsSet)
  const watchedRefs = useWatchlistsStore((s) => s.watchedRefs)
  const activeListId = useWatchlistsStore((s) => s.state.activeListId)
  const addToWatchlist = useWatchlistsStore((s) => s.addToWatchlist)
  const isAdd = overlay.mode === 'watchlistAdd'

  const { showResults, recentEntries, watchedEntries, hasQuery } =
    usePairSearchData(query, watchedSymbols)
  // The queries `usePairSearchData` reads, asked again for who has answered.
  // Same keys, so this is a cache read and not a second request.
  const {
    isSearchActive,
    isFetching: searchFetching,
    isPending: searchPending,
    hasLocalResults,
    sources,
    retryFailed,
  } = useInstrumentSearch(query)
  const { items: instruments, isLoading: catalogLoading } =
    useMarketInstruments()

  // Without a provider that query never leaves `pending`, and the screen would
  // wait for good.
  const { pluginManager, pluginStateVersion } = usePairlens()
  const hasSearchProvider = useMemo(
    () =>
      pluginManager.getPluginForCapability('market-data:discovery:search') !==
      null,
    // pluginStateVersion is the re-run trigger; pluginManager reads are non-reactive
    [pluginManager, pluginStateVersion],
  )

  const route = usePairRouting()
  const marketOf = useCallback(
    (entry: PairEntry) => route(entry).market,
    [route],
  )
  const prices = useSearchPrices(marketOf)
  const sourceName = useSourceNames()
  const { availableMarkets: adapters } = useMarketData()

  const [, trackRecent] = useRecentPairs()
  const [, setAssetClassMap] = usePersistedState<Record<string, string>>(
    'pair-picker.assetClassMap',
    {},
  )

  // ── What there is to show ──────────────────────────────────────────

  const find = useCallback(
    (entries: Array<PairEntry>): Array<FoundPair> =>
      entries
        .map((entry) => foundPair(entry, route(entry)))
        .filter(({ routing }) => kind === null || routing.kind === kind),
    [route, kind],
  )
  const catalog = useMemo(
    () => instruments.map(instrumentToPairEntry),
    [instruments],
  )
  // One kind and nothing typed: the first page of the catalog's own list.
  const { items: ofKind, isLoading: ofKindLoading } = useMarketInstruments({
    assetClass: kind
      ? ASSET_CLASS_FILTER_FOR[VENUE_KIND_CLASS[kind]]
      : undefined,
  })

  /** Who is asked beyond this phone, of the kind that is picked. */
  const asked = useMemo(
    () =>
      hasQuery
        ? sources.filter(
            ({ id }) => kind === null || venueKindOf(id, adapters) === kind,
          )
        : [],
    [hasQuery, sources, kind, adapters],
  )

  const late = useMemo(() => {
    const seen = new Set<string>()
    return asked
      .map(({ id, items }) => ({
        id,
        rows: find(items.map(instrumentToPairEntry))
          .filter((row) => !seen.has(row.id) && seen.add(row.id))
          .slice(0, MAX_PER_SOURCE),
      }))
      .filter(({ rows }) => rows.length > 0)
  }, [asked, find])

  // Filtered BEFORE it is cut: a kind has to see every match, or the ones
  // ranked past the cut read as "nothing" while they exist.
  const known = useMemo(() => {
    if (hasQuery) {
      const later = new Set(
        sources.flatMap(({ items }) =>
          items.map((item) => {
            const entry = instrumentToPairEntry(item)
            return foundPair(entry, route(entry)).id
          }),
        ),
      )
      return once(find(showResults))
        .filter(({ id }) => !later.has(id))
        .slice(0, MAX_RESULTS)
    }
    if (kind === null) return []
    return once(find(catalog), find(recentEntries), find(watchedEntries)).slice(
      0,
      MAX_RESULTS,
    )
  }, [
    hasQuery,
    kind,
    sources,
    route,
    find,
    showResults,
    ofKind,
    recentEntries,
    watchedEntries,
  ])

  const { things: allThings, named } = useSearchThings(words, focusedVenue)
  const things = kind === null && !isAdd ? allThings : NO_THINGS

  const { hit, thingHit, rows, thingRows, lateRows } = useMemo(() => {
    const q = words.toLowerCase()
    const isTicker = known.some(
      ({ entry }) =>
        entry.base.toLowerCase() === q || entry.symbol.toLowerCase() === q,
    )
    const venueNamed = things[0] !== undefined && 'venue' in things[0].does
    if (things.length > 0 && named && (venueNamed || !isTicker)) {
      return {
        hit: null,
        thingHit: things[0],
        rows: known,
        thingRows: things.slice(1),
        lateRows: late,
      }
    }
    if (known.length > 0) {
      return {
        hit: known[0],
        thingHit: null,
        rows: known.slice(1),
        thingRows: things,
        lateRows: late,
      }
    }
    // Nothing here: the first answer from outside is the answer.
    const first = late.at(0)
    return {
      hit: first?.rows.at(0) ?? null,
      thingHit: null,
      rows: NO_ROWS,
      thingRows: things,
      lateRows: first
        ? [{ ...first, rows: first.rows.slice(1) }, ...late.slice(1)].filter(
            (group) => group.rows.length > 0,
          )
        : late,
    }
  }, [known, late, things, named, words])

  const browsing = !hasQuery && kind === null
  const recents = useMemo(
    () => (browsing ? once(find(recentEntries)).slice(0, MAX_RECENT) : NO_ROWS),
    [browsing, find, recentEntries],
  )
  const crossClass = useMemo(
    () =>
      crossClassPairFor(
        { cls: focusedClass, id: focusedInstrument },
        new Map(catalog.map((entry) => [entry.symbol, entry])),
      ),
    [catalog, focusedClass, focusedInstrument],
  )
  const shownAbove = useMemo(
    () => new Set(recents.map(({ id }) => id)),
    [recents],
  )
  const crossRows = useMemo(
    () =>
      browsing && crossClass
        ? find([crossClass.entry]).filter(({ id }) => !shownAbove.has(id))
        : NO_ROWS,
    [browsing, crossClass, find, shownAbove],
  )
  const watchedRows = useMemo(
    () =>
      browsing
        ? once(find(watchedEntries)).filter(
            ({ id }) =>
              !shownAbove.has(id) && !crossRows.some((row) => row.id === id),
          )
        : NO_ROWS,
    [browsing, find, watchedEntries, shownAbove, crossRows],
  )
  const topRows = useMemo(() => {
    if (!browsing || recents.length > 0 || watchedRows.length > 0) {
      return NO_ROWS
    }
    const featured = catalog.filter((entry) => entry.featured)
    return once(find(featured.length > 0 ? featured : catalog)).slice(0, 8)
  }, [browsing, recents, watchedRows, catalog, find])

  // ── Whether that is all ────────────────────────────────────────────

  // Offline nobody is asked, so nobody is waited for.
  const searching =
    prices.online &&
    (asked.some(({ status }) => status === 'waiting') ||
      (kind === null &&
        isSearchInFlight({
          hasQuery,
          isSearchActive,
          hasSearchProvider,
          searchFetching,
          searchPending,
          catalogLoading,
          hasLocalResults,
        })))
  const empty =
    hasQuery &&
    !hit &&
    !thingHit &&
    thingRows.length === 0 &&
    lateRows.length === 0
  const seeking = empty && searching

  const stamp = [
    hit?.id ?? thingHit?.id,
    ...thingRows.map(({ id }) => id),
    ...rows.map(({ id }) => id),
    ...lateRows.map((group) => group.rows.map(({ id }) => id).join('|')),
    ...recents.map(({ id }) => id),
    ...crossRows.map(({ id }) => id),
    ...watchedRows.map(({ id }) => id),
    ...topRows.map(({ id }) => id),
    seeking,
    empty,
  ].join('|')
  useGlide(scrollerRef, stamp, `${kind}|${words.toLowerCase()}`)
  const below = useLateBelow(scrollerRef, stamp)

  // ── Picking ────────────────────────────────────────────────────────

  const pick = useCallback(
    ({ entry, routing }: FoundPair, from: HTMLElement) => {
      // A row pressed while the sheet is already leaving is not a choice.
      if (isClosing()) return
      haptic('selection')
      // Pin BEFORE navigation: a token's exact address has to be in the
      // directory before anything downstream resolves the symbol.
      pinSelectedEntry(entry)
      if (isAdd) {
        addToWatchlist(entryToInstrumentRef(entry), [activeListId])
        return
      }
      // A pair the venue in focus does not list takes the venue with it, as
      // the note under it said.
      const ref = entryToMarketRef(entry, routing.market)
      if (ref.cls !== focusedClass) {
        track('venue_class_switched', {
          venue: routing.market,
          asset_class: ref.cls,
          outcome: 'moved',
          source: 'mobile-pair-picker',
        })
      }
      flyToChip(from, `var(--${assetClassVisual(ref.cls).hue})`)
      if (routing.market !== focusedVenue) setFocusedVenue(routing.market)
      setFocusedPair(entry.symbol, ref.cls)
      trackRecent(ref)
      if (entry.assetClass) {
        setAssetClassMap((prev) => ({
          ...prev,
          [entry.symbol]: entry.assetClass as string,
        }))
      }
      // The chart is already on the new pair while the sheet goes down.
      close('down')
    },
    [
      isClosing,
      isAdd,
      addToWatchlist,
      activeListId,
      focusedClass,
      focusedVenue,
      setFocusedVenue,
      setFocusedPair,
      trackRecent,
      setAssetClassMap,
      close,
    ],
  )
  const { endOf, lineOf, open } = useOpenThing(motion, overlay)
  const openPlace = useCallback(
    (place: Place, from: HTMLElement) =>
      open(
        {
          id: place.id,
          label: '',
          hint: '',
          fill: place.fill,
          face: { icon: place.icon },
          does: { place },
        },
        from,
      ),
    [open],
  )

  const ask = () => {
    if (isClosing()) return
    haptic('selection')
    setActiveTab('copilot')
    askAssistant(words, { typed: true })
    close('down')
  }

  const card = () =>
    scrollerRef.current?.querySelector<HTMLElement>('[data-glide-big]')

  const latest = useRef({ pick, hit })
  latest.current = { pick, hit }
  const found = hit !== null
  useEffect(() => {
    if (!eager || !found) return
    const timer = setTimeout(() => {
      const now = latest.current
      const from = card()
      if (now.hit && from) now.pick(now.hit, from)
    }, EAGER_MS)
    return () => clearTimeout(timer)
  }, [eager, found])

  /** The keyboard's own key opens the card, or says it when there is none. */
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const from = card()
    if (hit && from) pick(hit, from)
    else if (thingHit && from) open(thingHit, from)
    else if (seeking) setEager(true)
    else if (empty && !isAdd && prices.online) ask()
  }

  // ── Drawing ────────────────────────────────────────────────────────

  const row = (one: FoundPair, isLate?: boolean) => (
    <PairRow
      current={
        one.entry.symbol === focusedPair &&
        one.cls === focusedClass &&
        one.routing.market === focusedVenue
      }
      found={one}
      key={one.id}
      late={isLate}
      onPick={pick}
      price={prices.priceOf(one.entry)}
      query={query}
      watched={isEntryWatched(one.entry, watchedRefs)}
    />
  )

  const tail = tailState({
    online: prices.online,
    pricedAt: prices.pricedAt,
    sources: asked,
    below: { ids: lateRows.map(({ id }) => id), count: below.count },
  })
  const kindFill = kind
    ? assetClassVisual(VENUE_KIND_CLASS[kind]).fill
    : undefined

  return (
    <PickerSheet
      className="z-[60]"
      label={t('search.short')}
      motion={motion}
      style={{ top: 'max(var(--pl-safe-top), 8px)', bottom: keyboard }}
    >
      <form
        className="flex h-[92px] shrink-0 items-center gap-2 px-4 pt-2"
        onSubmit={submit}
      >
        <input
          aria-label={t('mobile.pickers.searchPlaceholder')}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          autoFocus
          className="h-20 min-w-0 flex-1 bg-transparent font-display leading-[80px] font-semibold tracking-[-0.065em] text-foreground caret-field-gold outline-none placeholder:text-raised placeholder:opacity-100"
          enterKeyHint="go"
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('search.short')}
          ref={inputRef}
          spellCheck={false}
          style={{ fontSize: fieldSize(query.length) }}
          value={query}
        />
        {query ? (
          <button
            aria-label={t('common.clear')}
            className="pl-press pl-hit-44 flex size-8 shrink-0 items-center justify-center rounded-chip bg-well text-muted-foreground"
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
            onMouseDown={keepKeyboard}
            type="button"
            {...PRESS}
          >
            <X className="size-4" />
          </button>
        ) : null}
        <button
          className="pl-press-text flex h-11 shrink-0 items-center px-1 text-base font-medium text-muted-foreground"
          onClick={() => close()}
          type="button"
          {...PRESS}
        >
          {t(isAdd ? 'common.done' : 'common.cancel')}
        </button>
      </form>

      <div
        aria-label={t('search.kinds')}
        className="flex shrink-0 gap-1.5 overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="group"
      >
        {KINDS.map(({ id, labelKey }) => (
          <button
            aria-pressed={id === kind}
            className={cn(
              'pl-press flex h-11 shrink-0 items-center rounded-xl px-[15px] text-[15px] font-medium',
              id === kind ? kindFill : 'bg-well text-foreground',
            )}
            key={id}
            onClick={() => {
              setKind(id === kind ? null : id)
              setEager(false)
            }}
            onMouseDown={keepKeyboard}
            type="button"
            {...PRESS}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>

      <div
        className="pl-pane-scroll relative mt-3.5 min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-4"
        ref={scrollerRef}
      >
        {hit ? (
          <PairCard
            adding={isAdd}
            found={hit}
            key={hit.id}
            onPick={pick}
            prices={prices}
            query={query}
            watched={isEntryWatched(hit.entry, watchedRefs)}
          />
        ) : null}
        {hit ? <OpensElsewhere found={hit} here={focusedVenue} /> : null}
        {thingHit ? (
          <ThingCard
            key={thingHit.id}
            line={lineOf(thingHit)}
            onPick={open}
            query={query}
            thing={thingHit}
          />
        ) : null}
        {hit || thingHit ? <div className="h-1.5" /> : null}

        {thingRows.map((thing) => (
          <ThingRow
            end={endOf(thing)}
            key={thing.id}
            onPick={open}
            query={query}
            thing={thing}
          />
        ))}
        {rows.map((one) => row(one))}
        {lateRows.map((group) => (
          <section key={group.id}>
            <Heading>
              <SourceLogo className="size-[18px]" id={group.id} />
              {t('search.onSource', { name: sourceName(group.id) })}
            </Heading>
            {group.rows.map((one) => row(one, true))}
          </section>
        ))}

        {seeking ? (
          asked.length > 0 ? (
            <SearchSeek
              eager={eager}
              onEager={() => setEager(true)}
              query={words}
              sources={asked}
            />
          ) : (
            <RowsWaiting count={5} />
          )
        ) : empty ? (
          isAdd || !prices.online ? (
            <p className="py-6 text-base text-muted-foreground">
              {t(
                prices.online
                  ? 'pairPicker.noPairsFound'
                  : 'mobile.search.notOnPhone',
              )}
            </p>
          ) : (
            <SearchAsk onAsk={ask} words={words} />
          )
        ) : null}
        {!hasQuery && kind !== null && known.length === 0 ? (
          ofKindLoading ? (
            <RowsWaiting count={5} />
          ) : isAdd ? (
            <p className="py-6 text-base text-muted-foreground">
              {t('pairPicker.startTyping')}
            </p>
          ) : (
            <ThingCard
              line={t('mobile.search.wholeList')}
              onPick={open}
              query=""
              thing={listOf(VENUE_KIND_CLASS[kind], t)}
            />
          )
        ) : null}

        {recents.length > 0 ? (
          <section>
            <Heading>{t('search.recent')}</Heading>
            {recents.map((one) => row(one))}
          </section>
        ) : null}
        {crossClass && crossRows.length > 0 ? (
          <section>
            <Heading>
              {t('pairPicker.otherClass', {
                cls: t(assetClassVisual(crossClass.cls).labelKey),
              })}
            </Heading>
            {crossRows.map((one) => row(one))}
          </section>
        ) : null}
        {topRows.length > 0 || (browsing && catalogLoading) ? (
          <section>
            <Heading>{t('search.topMarkets')}</Heading>
            {topRows.length > 0 ? (
              topRows.map((one) => row(one))
            ) : (
              <RowsWaiting count={5} />
            )}
          </section>
        ) : null}
        {browsing && !isAdd ? (
          <section>
            <Heading>{t('mobile.search.goTo')}</Heading>
            <div className="grid grid-cols-4 gap-x-1 gap-y-3.5 pt-2.5 pb-2">
              {GRID_PLACES.map((place) => (
                <button
                  className="pl-press grid content-start justify-items-center gap-2 text-center text-[12.5px] leading-[1.15] font-medium [overflow-wrap:anywhere]"
                  key={place.id}
                  onClick={(event) => openPlace(place, event.currentTarget)}
                  type="button"
                  {...PRESS}
                >
                  <span className="flex" data-glide-face>
                    <ThingFace
                      face={{ icon: place.icon }}
                      fill={place.fill}
                      quiet={place.quiet}
                      size={44}
                    />
                  </span>
                  {t(place.labelKey)}
                </button>
              ))}
            </div>
          </section>
        ) : null}
        {watchedRows.length > 0 ? (
          <section>
            <Heading>{t('search.watched')}</Heading>
            {watchedRows.map((one) => row(one))}
          </section>
        ) : null}
        <SnapshotAgeFooter visible={hasQuery && known.length > 0} />
      </div>

      <div
        className="shrink-0 px-3"
        style={{
          paddingBottom: keyboard > 0 ? 8 : 'max(var(--pl-safe-bottom), 10px)',
        }}
      >
        {tail ? (
          <SearchTail
            onMore={below.goTo}
            onRetry={retryFailed}
            phone
            state={tail}
          />
        ) : null}
      </div>
    </PickerSheet>
  )
})

/** A key beside the field does not take the keyboard away. */
const keepKeyboard = (event: MouseEvent) => event.preventDefault()

/** The list Discover has for a kind, for when none of it is known here. */
function listOf(cls: InstrumentClass, t: TFunction): SearchThing {
  const icon = assetClassIcon(cls)
  const { nameKey: labelKey, hue } = assetClassVisual(cls)
  const place: Place = {
    id: `list-${cls}`,
    icon,
    fill: `var(--${hue})`,
    labelKey,
    hintKey: 'mobile.search.wholeList',
    keywords: [],
    to: {
      overlay:
        cls === 'prediction' ? { kind: 'events' } : { kind: 'markets', cls },
    },
  }
  return {
    id: place.id,
    label: t(labelKey),
    hint: '',
    fill: place.fill,
    face: { icon },
    does: { place },
  }
}

const NO_ROWS: Array<FoundPair> = []
const NO_THINGS: Array<SearchThing> = []

function Heading({ children }: { children: ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 pt-3 pb-0.5 text-[15px] leading-tight font-medium">
      {children}
    </h2>
  )
}

/**
 * The venue in focus does not list it and another one does. A pair nobody else
 * lists has nothing to explain: its own line already says so.
 */
function OpensElsewhere({ found, here }: { found: FoundPair; here: string }) {
  const { t } = useTranslation()
  const { entry, routing } = found
  const pair = usePairDisplayLabel(entry.symbol)
  if (routing.unlistedOn === null || routing.market === here) return null
  return (
    <p className="mt-2 mb-1.5 flex gap-2.5 rounded-[14px] bg-well px-3.5 py-3 text-sm leading-[1.4]">
      <Repeat
        aria-hidden
        className="mt-0.5 size-[17px] shrink-0 text-muted-foreground"
      />
      {t('mobile.pickers.notListedCallout', {
        pair,
        venue: routing.unlistedOn,
        other: routing.label,
      })}
    </p>
  )
}
