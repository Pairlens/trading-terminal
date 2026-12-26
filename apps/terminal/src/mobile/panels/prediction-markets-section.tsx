// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Discover's prediction strip: a handful of live event contracts between the
 * featured pairs and the news feed.
 *
 * **The section gates itself, header included.** It renders exactly nothing
 * unless an ACTIVE plugin declares `market-data:events` for a venue of the
 * prediction class. That is a compliance boundary, not a nicety: a deployment
 * that drops the `predictions` family, or a user who disables both connectors
 * in the Plugin Store, must not be shown an event board or a heading promising
 * one. `usePredictionVenues` reads the plugin manager through
 * `pluginStateVersion`, so toggling a connector removes this strip live rather
 * than at the next reload.
 *
 * **A venue a browser cannot reach is not an error here.** Kalshi's API
 * refuses foreign origins, so on a phone it answers with a typed refusal and
 * no events. The desktop pane draws a banner per venue; a phone strip cannot
 * afford one, so the working venues are listed and the unreachable ones are
 * named once, in a single line, and only when they are the reason the strip is
 * otherwise empty.
 *
 * Same react-query entry as the events screen (`usePredictionEvents` keys on
 * the venue set, the query and the category), so opening "All events" from
 * here is a cache read, not a second fan-out.
 */
import { memo, useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { useMobileActions } from '../mobile-focus-context'
import { openFrom } from '../lib/open-from'
import {
  desktopOnlyLabels,
  mergePredictionEvents,
  shouldNameVenues,
} from '../lib/prediction-preview'
import { BlockHead } from '../primitives/phone-kit'
import { PRESS } from '../primitives/press'
import type { MouseEvent } from 'react'
import type { PredictionEventRow } from '../lib/prediction-preview'
import { EventThumbnail } from '@/components/predictions/event-pieces'
import {
  usePredictionEvents,
  usePredictionVenues,
} from '@/hooks/use-prediction-events'
import { favouriteOf } from '@/lib/predictions/race'
import { formatProbability } from '@/lib/predictions/odds-lines'

/** As many as the featured pairs. */
const PREVIEW_COUNT = 5

/**
 * Asked for more than is shown: resolved events and rows no venue can price
 * are dropped after the fetch, and a short answer would leave the block short.
 */
const PREVIEW_FETCH = 12

export const PredictionMarketsSection = memo(
  function PredictionMarketsSection() {
    const { t } = useTranslation()
    const { pushOverlay } = useMobileActions()
    const venues = usePredictionVenues()

    const { data, isLoading } = usePredictionEvents({
      venues,
      query: '',
      category: null,
      limit: PREVIEW_FETCH,
    })

    const openEvents = useCallback(
      () => pushOverlay({ kind: 'events' }),
      [pushOverlay],
    )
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

    // Hooks first, gate second: the venue list is the compliance check and it
    // cannot short-circuit the query hook above it.
    if (venues.length === 0) return null

    const rows = mergePredictionEvents(data, PREVIEW_COUNT)
    const unreachable = desktopOnlyLabels(data)

    // Nothing to say and nothing to explain: no heading either. An empty
    // section reads as a broken one.
    if (rows.length === 0 && !isLoading && unreachable.length === 0) return null

    return (
      <section className="pt-6">
        <BlockHead
          more={rows.length > 0 ? t('mobile.discover.allEvents') : undefined}
          onMore={rows.length > 0 ? openEvents : undefined}
          title={t('mobile.discover.predictions')}
        />
        <div className="mt-2.5 flex flex-col gap-1.5">
          {rows.length > 0 ? (
            rows.map((row) => (
              <EventRow
                key={`${row.market}:${row.event.id}`}
                onOpen={openEvent}
                row={row}
                showVenue={shouldNameVenues(rows)}
              />
            ))
          ) : isLoading ? (
            [0, 1, 2].map((row) => (
              <div
                aria-hidden
                className="h-[76px] rounded-[18px] bg-card"
                key={row}
              />
            ))
          ) : (
            <p className="text-sm leading-snug text-pretty text-quiet">
              {t('events.venueDesktopOnly', { venue: unreachable.join(', ') })}
            </p>
          )}
        </div>
      </section>
    )
  },
)

/** The question, its favourite, and how likely that is. */
const EventRow = memo(function EventRow({
  row,
  showVenue,
  onOpen,
}: {
  row: PredictionEventRow
  showVenue: boolean
  onOpen: (row: PredictionEventRow) => void
}) {
  const favourite = favouriteOf(row.event)
  const open = (event: MouseEvent<HTMLElement>) => {
    openFrom(event.currentTarget)
    onOpen(row)
  }
  return (
    <button
      className="pl-press-row flex min-h-[76px] w-full items-center gap-3 rounded-[18px] bg-card py-3 pr-3.5 pl-3 text-left"
      onClick={open}
      type="button"
      {...PRESS}
    >
      <EventThumbnail
        className="size-12 rounded-xl"
        imageUrl={row.event.imageUrl}
      />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-display text-lg leading-[1.05] font-semibold tracking-[-0.035em] text-balance">
          {row.event.title}
        </span>
        <span className="mt-1 block truncate text-[13px] text-quiet">
          {[favourite?.label, showVenue ? row.label : null]
            .filter(Boolean)
            .join(', ')}
        </span>
      </span>
      {favourite?.price != null ? (
        <span className="shrink-0 font-display text-2xl leading-none font-semibold tracking-[-0.05em] text-asset-prediction-text tabular-nums">
          {formatProbability(favourite.price)}
        </span>
      ) : null}
    </button>
  )
})
