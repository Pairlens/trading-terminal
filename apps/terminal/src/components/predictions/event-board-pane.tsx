// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The discovery board: every live question as a card, its answers as bars.
 *
 * The search box narrows the venue's own board when it can, and asks the venue
 * when it cannot: the fetch holds a hundred events per venue, so anything past
 * that only exists behind a venue-side query.
 */
import { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, Vote } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Input } from '@pairlens/ui/components/ui/input'

import { EventCard } from './event-card'
import { EventDialog } from './event-dialog'
import { EventBoardSkeleton } from './prediction-skeletons'
import type { BoardEvent, BoardSort } from '@/lib/predictions/board'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import {
  PANE_FOOTNOTE,
  PaneEmpty,
  PaneErrorBanner,
} from '@/components/panes/pane-primitives'
import { SkeletonStatus } from '@/components/panes/pane-skeletons'
import {
  usePredictionEvents,
  usePredictionVenues,
} from '@/hooks/use-prediction-events'
import { useSilentVenueMessage } from '@/hooks/use-silent-venue-message'
import {
  BOARD_SORTS,
  flattenBoardEvents,
  liveMarketCount,
  sortBoardEvents,
} from '@/lib/predictions/board'
import { useDiscoveryFilterStore } from '@/lib/predictions/discovery-filter-store'
import { usePredictionSelect } from '@/lib/predictions/navigate'

/**
 * Literal keys, not a template. The i18n audit can only verify a `t()` call
 * whose key is a literal, and a sort control nobody can audit is exactly where
 * a missing translation hides.
 */
const SORT_LABEL_KEYS: Record<BoardSort, string> = {
  trending: 'eventBoard.sort.trending',
  new: 'eventBoard.sort.new',
  endingSoon: 'eventBoard.sort.endingSoon',
  volume: 'eventBoard.sort.volume',
  biggestMove: 'eventBoard.sort.biggestMove',
}

export function EventBoardPane() {
  const { t } = useTranslation()
  const venues = usePredictionVenues()
  const select = usePredictionSelect()
  const category = useDiscoveryFilterStore((s) => s.category)
  const query = useDiscoveryFilterStore((s) => s.query)
  const setQuery = useDiscoveryFilterStore((s) => s.setQuery)
  const [sort, setSort] = useState<BoardSort>('trending')
  // The event whose full field is open, or null. Held here rather than per
  // card so only one reader can ever be mounted.
  const [fullField, setFullField] = useState<BoardEvent | null>(null)

  // The venue-side search runs on the deferred value; the local filter runs on
  // every keystroke. So typing narrows what is already loaded instantly, and
  // the venue is only asked once the user stops.
  const deferredQuery = useDeferredValue(query)

  const { data, isLoading } = usePredictionEvents({
    venues,
    query: deferredQuery.trim(),
    category: null,
  })
  useSilentVenueMessage(deferredQuery.trim() ? undefined : data)

  const rows = useMemo(() => {
    const flat = flattenBoardEvents(data, { category, query })
    return sortBoardEvents(flat, sort)
  }, [data, category, query, sort])

  // Markets, not events: a market is what the search can find, and a board of
  // a hundred events is several thousand questions.
  const liveCount = useMemo(() => liveMarketCount(data), [data])

  const desktopOnly = (data ?? []).filter((venue) => venue.desktopOnly)
  const failed = (data ?? []).filter((v) => v.error && !v.desktopOnly)
  // Nobody answered, which is not the same as nobody having anything.
  const unread = failed.length > 0 && liveCount === 0

  // A venue is named on its cards only where the board mixes several.
  const mixed = (data ?? []).filter((v) => v.events.length > 0).length > 1
  const icons = useMemo(
    () => new Map(venues.map((v) => [v.market, v.plugin.manifest.icon])),
    [venues],
  )
  const [gridRef, grid] = useBoardGrid()

  if (venues.length === 0) {
    return (
      <PaneEmpty
        body={t('events.noVenuesBody')}
        icon={Vote}
        title={t('events.noVenuesTitle')}
      />
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 pt-0.5 pb-2.5">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[17px] -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={t('events.searchPlaceholder')}
            className="h-10 rounded-full pl-10 text-sm"
            onChange={(e) => setQuery(e.target.value)}
            // The count is of what the venues have answered with, so before
            // they answer there is no count to state — "Search 0 live markets"
            // is a wrong number rather than a placeholder.
            placeholder={
              isLoading && liveCount === 0
                ? t('events.searchPlaceholder')
                : t('eventBoard.searchPlaceholder', { count: liveCount })
            }
            value={query}
          />
        </div>
        <div className="flex flex-wrap gap-0.5">
          {BOARD_SORTS.map((option) => (
            <button
              aria-pressed={sort === option}
              className={cn(PICK, sort === option && PICK_ON)}
              key={option}
              onClick={() => setSort(option)}
              type="button"
            >
              {t(SORT_LABEL_KEYS[option])}
            </button>
          ))}
        </div>
      </div>

      <div
        aria-busy={isLoading && rows.length === 0}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {failed.length > 0 && (
          <div className="flex flex-col gap-1.5 pb-2.5">
            {failed.map((venue) => (
              <PaneErrorBanner
                key={venue.market}
                message={venue.error ?? ''}
                venue={venue.label}
              />
            ))}
          </div>
        )}

        {/* Always there, so the columns are counted before the first card. */}
        <div ref={gridRef} />
        {rows.length === 0 && isLoading ? (
          // The board's own grid with the questions taken out, so the cards
          // fill in where they already are instead of the board assembling
          // itself under the reader.
          <>
            <SkeletonStatus label={t('eventBoard.loadingTitle')} />
            <EventBoardSkeleton columns={grid.columns} />
          </>
        ) : rows.length === 0 ? (
          <PaneEmpty
            body={
              query
                ? t('events.noMatchesBody')
                : unread
                  ? t('events.tryLater')
                  : t('events.emptyBody')
            }
            icon={Vote}
            title={
              query
                ? t('events.noMatchesTitle')
                : unread
                  ? t('events.failed')
                  : t('events.emptyTitle')
            }
          />
        ) : (
          <div
            className="grid"
            style={{
              gap: GAP,
              gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
            }}
          >
            {rows.map((row) => (
              <EventCard
                answerWidth={grid.answerWidth}
                key={row.key}
                onOpenField={setFullField}
                row={row}
                sort={sort}
                venueIcon={mixed ? icons.get(row.market) : undefined}
              />
            ))}
          </div>
        )}

        {/* At the end, not on top: the rail beside this board already carries
            the venue's state, and a line about an absent venue over a full
            board reads as an error. */}
        {desktopOnly.map((venue) => (
          <p className={cn('pt-2.5', PANE_FOOTNOTE)} key={venue.market}>
            {t('events.venueDesktopOnly', { venue: venue.label })}
          </p>
        ))}
      </div>

      {/* The full field, read from the payload the board already holds — see
          `EventDialog`. Picking a runner there does what picking one on a card
          does: pin, then navigate. */}
      <EventDialog
        event={fullField?.event ?? null}
        onOpenChange={(open) => !open && setFullField(null)}
        onSelect={(event, market, pairKey, label) => {
          if (!fullField) return
          select.select({
            venue: fullField.market,
            event,
            market,
            pairKey,
            label,
          })
          setFullField(null)
        }}
        venueLabel={fullField?.venueLabel ?? ''}
      />
    </div>
  )
}

/** Widths at which the board gains a column. */
const TWO_COLUMNS = 560
const THREE_COLUMNS = 1180
const GAP = 10
const CARD_PADDING = 32

/**
 * How many cards fit side by side, and how wide an answer inside one is.
 *
 * Measured once here rather than by every card: they are all the same width,
 * and each one needs the number to decide whether an answer's name fits inside
 * its own bar. Rounded, so dragging the board's edge does not redraw a hundred
 * cards on every pixel.
 */
function useBoardGrid(): [
  ref: (el: HTMLElement | null) => void,
  grid: { columns: number; answerWidth: number },
] {
  const [grid, setGrid] = useState({ columns: 2, answerWidth: 340 })
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    const measure = () => {
      const width = el.clientWidth
      if (width === 0) return
      const columns = width >= THREE_COLUMNS ? 3 : width >= TWO_COLUMNS ? 2 : 1
      const card = (width - GAP * (columns - 1)) / columns
      const answerWidth = Math.floor((card - CARD_PADDING) / 12) * 12
      setGrid((was) =>
        was.columns === columns && was.answerWidth === answerWidth
          ? was
          : { columns, answerWidth },
      )
    }
    measure()
    observer.current = new ResizeObserver(measure)
    observer.current.observe(el)
  }, [])
  return [ref, grid]
}
