// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What settles next.
 *
 * The one thing a volume-ranked board cannot tell you: 60% a month out and 60%
 * an hour out are different bets, and the second one is nearly decided. Rows
 * are sorted by the clock alone, and anything already settled is dropped
 * rather than shown at "closed" — this pane is about what is still tradeable.
 *
 * The right-hand number is the probability, not the price. This is a reading
 * rail: it answers "where does the market have this, with hours to go".
 *
 * Reads the same unfiltered events entry as the rest of the board and narrows
 * by the rail's category at render.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarClock } from 'lucide-react'

import { cn } from '@pairlens/ui'

import { ResolvingSoonSkeleton } from './prediction-skeletons'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import { SkeletonStatus } from '@/components/panes/pane-skeletons'
import {
  usePredictionEvents,
  usePredictionVenues,
} from '@/hooks/use-prediction-events'
import { useSilentVenueMessage } from '@/hooks/use-silent-venue-message'
import { collectResolvingSoon } from '@/lib/predictions/board'
import { useDiscoveryCategory } from '@/lib/predictions/discovery-filter-store'
import { usePredictionSelect } from '@/lib/predictions/navigate'
import { formatProbability } from '@/lib/predictions/odds-lines'
import { formatTimeUntil } from '@/lib/format-time'

/** Rows the rail has room for before it becomes a second board. */
const MAX_ROWS = 25

/** Inside this window the countdown is the news, so it is written at full strength. */
const URGENT_MS = 24 * 3_600_000

export function ResolvingSoonPane() {
  const { t } = useTranslation()
  const venues = usePredictionVenues()
  const category = useDiscoveryCategory()
  const select = usePredictionSelect()

  const { data, isLoading } = usePredictionEvents({
    venues,
    query: '',
    category: null,
  })
  useSilentVenueMessage(data)

  const rows = useMemo(
    () => collectResolvingSoon(data, { category, limit: MAX_ROWS }),
    [data, category],
  )

  if (venues.length === 0) {
    return (
      <PaneEmpty
        body={t('events.noVenuesBody')}
        icon={CalendarClock}
        title={t('events.noVenuesTitle')}
      />
    )
  }

  // Same rows, same countdown line, same right-hand probability — only the
  // readings are missing, so only they shimmer.
  if (isLoading && rows.length === 0) {
    return (
      <div aria-busy className="h-full overflow-hidden">
        <SkeletonStatus label={t('resolvingSoon.loadingTitle')} />
        <ResolvingSoonSkeleton />
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <PaneEmpty
        body={t('resolvingSoon.emptyBody')}
        icon={CalendarClock}
        title={t('resolvingSoon.emptyTitle')}
      />
    )
  }

  return (
    <div className="h-full divide-y divide-(--pane-rule) overflow-y-auto">
      {rows.map((row) => {
        const urgent = row.endMs - Date.now() < URGENT_MS
        return (
          <button
            className="group/row flex w-full items-start justify-between gap-3 py-2.5 text-left outline-none"
            key={row.key}
            onClick={() => {
              if (!row.outcome) return
              select.select({
                venue: row.market,
                event: row.event,
                market: row.marketSummary,
                pairKey: row.outcome.pairKey,
                label: row.outcome.label,
              })
            }}
            type="button"
          >
            <span className="min-w-0">
              <span className="line-clamp-2 text-[13.5px] leading-[1.25] font-medium decoration-1 underline-offset-2 group-hover/row:underline group-focus-visible/row:underline">
                {row.title}
              </span>
              <span className="mt-1 block text-[12.5px] leading-snug text-muted-foreground">
                {row.qualifier && `${row.qualifier}. `}
                <span className={cn(urgent && 'font-medium text-foreground')}>
                  {t('resolvingSoon.resolves', {
                    when: formatTimeUntil(row.endMs),
                  })}
                </span>
              </span>
            </span>
            <span className="shrink-0 font-mono text-[13.5px] leading-[1.25] font-semibold tabular-nums">
              {row.price === null ? '--' : formatProbability(row.price)}
            </span>
          </button>
        )
      })}
    </div>
  )
}
