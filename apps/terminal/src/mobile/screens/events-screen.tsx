// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Prediction markets: every open event, the busiest first.
 *
 * Same react-query entry as Discover's rows, so arriving from there is a cache
 * read. The venue and subject picks are VIEWS over one result, never a
 * narrower fetch: `usePredictionEvents` keys on the whole venue set for that
 * reason, and a pick answers at once.
 *
 * **A venue a browser cannot reach is said, not hidden.** Kalshi's API refuses
 * foreign origins, so on a phone it answers with a typed refusal and no
 * events. One line says so under the list, and it is the whole answer where it
 * is the only venue asked.
 *
 * A venue returns a hundred events and the cards differ in height, which is the
 * shape a virtualizer is worst at. They are all mounted, but not at once: the
 * screen opens on the first few and the rest follow when it stands
 * (`useFillingIn`). The browser is told to leave the ones out of view alone
 * (`.pl-far`): scrolling them cost Safari half its frames.
 */
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FilterField } from '../primitives/filter-field'
import { FullScreenOverlay } from '../primitives/full-screen-overlay'
import { Picks } from '../primitives/phone-kit'
import { ScreenNote } from '../primitives/screen-note'
import { PredictionEventCard } from '../panels/prediction-event-card'
import { useFillingIn } from '../lib/use-filling-in'
import { useOpenPredictionOutcome } from '../lib/use-open-prediction-outcome'
import {
  categoriesOf,
  desktopOnlyLabels,
  mergePredictionEvents,
  shouldNameVenues,
} from '../lib/prediction-preview'
import { useMobileActions } from '../mobile-focus-context'
import type { MobileOverlay } from '../mobile-focus-context'
import type { PredictionEventRow } from '../lib/prediction-preview'
import {
  usePredictionEvents,
  usePredictionVenues,
} from '@/hooks/use-prediction-events'
import { useSilentVenueMessage } from '@/hooks/use-silent-venue-message'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import {
  predictionCategoryIcon,
  predictionCategoryLabel,
} from '@/lib/predictions/category-display'

const ALL = 'all'
/** What a tall phone shows when the screen opens. */
const FIRST = 6

export default memo(function EventsScreen({
  onClose,
}: {
  overlay: Extract<MobileOverlay, { kind: 'events' }>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const venues = usePredictionVenues()
  const openOutcome = useOpenPredictionOutcome()
  const { pushOverlay } = useMobileActions()
  const openEvent = useCallback(
    (row: PredictionEventRow) =>
      pushOverlay({
        kind: 'predictionEvent',
        event: row.event,
        venue: row.market,
        venueLabel: row.label,
      }),
    [pushOverlay],
  )

  const [query, setQuery] = useState('')
  const wanted = useDeferredValue(query.trim())
  const [venue, setVenue] = useState<string>(ALL)
  const [category, setCategory] = useState<string>(ALL)

  const { data, isLoading, error } = usePredictionEvents({
    venues,
    query: wanted,
    category: null,
  })
  useSilentVenueMessage(wanted ? undefined : data)

  const onBoard = useMemo(
    () =>
      mergePredictionEvents(
        venue === ALL ? data : data?.filter((v) => v.market === venue),
      ),
    [data, venue],
  )
  const categories = useMemo(() => categoriesOf(onBoard), [onBoard])
  // A subject that left the board with the last search is no pick any more.
  const subject = categories.includes(category) ? category : ALL
  const rows = useMemo(
    () =>
      subject === ALL
        ? onBoard
        : onBoard.filter((row) => row.event.category === subject),
    [onBoard, subject],
  )
  // Drawn in between frames, so a refresh does not stop a finger that scrolls.
  const drawn = useDeferredValue(rows)
  const shown = useFillingIn(drawn.length, FIRST)
  const unreachable = desktopOnlyLabels(
    venue === ALL ? data : data?.filter((v) => v.market === venue),
  )
  const manyVenues = useMemo(
    () => shouldNameVenues(mergePredictionEvents(data)),
    [data],
  )

  // Hooks first, gate second: the venue list is the compliance check.
  if (venues.length === 0) return null

  return (
    <FullScreenOverlay
      onBack={onClose}
      title={t(assetClassVisual('prediction').nameKey)}
    >
      <div className="px-4 pt-1">
        <FilterField
          label={t('events.searchPlaceholder')}
          onChange={setQuery}
          value={query}
        />
      </div>
      {manyVenues || venue !== ALL ? (
        <Picks
          className="px-4 pt-2"
          items={[
            { id: ALL, label: t('markets.assetClass.all') },
            ...venues.map((v) => ({ id: v.market, label: v.label })),
          ]}
          label={t('mobile.predictions.venuePicks')}
          onPick={setVenue}
          value={venue}
        />
      ) : null}
      {categories.length > 1 ? (
        <Picks
          className="px-4 pt-2"
          items={[
            { id: ALL, label: t('events.allCategories') },
            ...categories.map((id) => ({
              id,
              label: predictionCategoryLabel(t, id),
              icon: predictionCategoryIcon(id),
            })),
          ]}
          label={t('mobile.predictions.subjectPicks')}
          onPick={setCategory}
          value={subject}
        />
      ) : null}

      <div className="flex flex-col gap-2 px-4 pt-2.5">
        {isLoading || (rows.length > 0 && drawn.length === 0) ? (
          <>
            <span className="sr-only" role="status">
              {t('events.loading')}
            </span>
            {[0, 1, 2, 3].map((row) => (
              <div
                aria-hidden
                className="h-[218px] animate-pulse rounded-[20px] bg-card motion-reduce:animate-none"
                key={row}
                style={{ animationDelay: `${row * 90}ms` }}
              />
            ))}
          </>
        ) : error ? (
          <ScreenNote body={t('events.tryLater')} title={t('events.failed')} />
        ) : rows.length > 0 ? (
          <>
            {drawn.slice(0, shown).map((row) => (
              <PredictionEventCard
                key={`${row.market}:${row.event.id}`}
                onOpenEvent={openEvent}
                onOutcome={openOutcome}
                row={row}
                showVenue={manyVenues && venue === ALL}
              />
            ))}
            {unreachable.length > 0 ? (
              <p className="pt-2 text-[13px] leading-normal text-quiet">
                {t('events.venueDesktopOnly', {
                  venue: unreachable.join(', '),
                })}
              </p>
            ) : null}
          </>
        ) : unreachable.length > 0 ? (
          // The venue already said something about itself. "No open events"
          // under that would read as a second verdict against the first.
          <ScreenNote
            body={t('events.venueDesktopOnly', {
              venue: unreachable.join(', '),
            })}
            title={t('events.desktopOnlyTitle')}
          />
        ) : (
          <ScreenNote
            body={wanted ? t('events.noMatchesBody') : t('events.emptyBody')}
            title={wanted ? t('events.noMatchesTitle') : t('events.emptyTitle')}
          />
        )}
      </div>
    </FullScreenOverlay>
  )
})
