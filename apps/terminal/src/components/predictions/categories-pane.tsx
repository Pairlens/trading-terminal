// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The discovery board's category rail.
 *
 * Counts come off the UNFILTERED events result — the same react-query entry
 * the board, the movers and the clock read — so picking a category narrows the
 * board without shrinking the rail that did the narrowing. The chip is a view,
 * never a narrower fetch; see `usePredictionEvents`.
 *
 * The counts are of the LOADED sample, not of the venue's universe, and that
 * is the honest reading: the board holds a hundred events per venue and this
 * rail counts exactly what it holds. A number scraped from somewhere else
 * would promise rows the board cannot show.
 *
 * The top row is "Trending" rather than "All" because that is what it selects:
 * no category filter, and the board's own default order, which on both venues
 * is the venue's front page.
 *
 * The venue block under it is not decoration. Half of what a prediction board
 * can show depends on which venue answered, and "Kalshi needs the desktop app"
 * is the difference between an empty board and a browser limitation.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Vote } from 'lucide-react'
import { cn } from '@pairlens/ui'
import { CategoryRailSkeleton } from './prediction-skeletons'
import type { LucideIcon } from 'lucide-react'
import { DesktopOnlyBadge } from '@/components/venues/desktop-only-badge'

import { PaneEmpty } from '@/components/panes/pane-primitives'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'
import {
  usePredictionEvents,
  usePredictionVenues,
} from '@/hooks/use-prediction-events'
import { useSilentVenueMessage } from '@/hooks/use-silent-venue-message'
import { track } from '@/lib/analytics-events'
import {
  TRENDING_ICON,
  predictionCategoryIcon,
  predictionCategoryLabel,
} from '@/lib/predictions/category-display'
import { useDiscoveryFilterStore } from '@/lib/predictions/discovery-filter-store'

export function CategoriesPane() {
  const { t } = useTranslation()
  const venues = usePredictionVenues()
  const category = useDiscoveryFilterStore((s) => s.category)
  const setCategory = useDiscoveryFilterStore((s) => s.setCategory)

  // Unfiltered, always: this is the entry every pane on the board shares.
  const { data, isLoading } = usePredictionEvents({
    venues,
    query: '',
    category: null,
  })
  useSilentVenueMessage(data)

  const { counts, total } = useMemo(() => {
    const map = new Map<string, number>()
    let all = 0
    for (const venue of data ?? []) {
      for (const event of venue.events) {
        all++
        if (!event.category) continue
        map.set(event.category, (map.get(event.category) ?? 0) + 1)
      }
    }
    return {
      counts: [...map.entries()].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      ),
      total: all,
    }
  }, [data])

  if (venues.length === 0) {
    return (
      <PaneEmpty
        body={t('events.noVenuesBody')}
        icon={Vote}
        title={t('events.noVenuesTitle')}
      />
    )
  }

  // Counts are of the loaded sample, so before it lands there is no count to
  // print. The Trending row stays real — it is the selected filter and it is
  // clickable now — and only its number shimmers; "Trending 0" is not a
  // placeholder, it is a wrong number.
  const pending = isLoading && counts.length === 0

  return (
    <div
      aria-busy={pending}
      className="flex h-full flex-col overflow-y-auto pt-0.5"
    >
      <div className="flex flex-col">
        {pending && <SkeletonStatus label={t('events.loading')} />}
        <CategoryRow
          active={category === null}
          count={pending ? null : total}
          icon={TRENDING_ICON}
          label={t('predictionCategories.trending')}
          onSelect={() => {
            track('prediction_category_selected', { category: null })
            setCategory(null)
          }}
        />
        {counts.map(([name, count]) => (
          <CategoryRow
            active={category === name}
            count={count}
            icon={predictionCategoryIcon(name)}
            key={name}
            label={predictionCategoryLabel(t, name)}
            onSelect={() => {
              const next = category === name ? null : name
              track('prediction_category_selected', { category: next })
              setCategory(next)
            }}
          />
        ))}
        {pending && <CategoryRailSkeleton />}
        {counts.length === 0 && !isLoading && (
          <p className="px-2.5 py-3 text-xs leading-relaxed text-muted-foreground">
            {t('predictionCategories.noneBody')}
          </p>
        )}
      </div>

      <div className="mt-3 border-t border-(--pane-rule) pt-3">
        <p className="pb-1 text-[12.5px] font-medium">
          {t('predictionCategories.venueHeading')}
        </p>
        {venues.map((venue) => {
          const result = (data ?? []).find((r) => r.market === venue.market)
          const blocked = Boolean(result?.desktopOnly || result?.error)
          const icon = venue.plugin.manifest.icon
          return (
            <div
              className={cn(
                'flex h-[34px] items-center gap-2 text-[13.5px] font-medium',
                blocked && 'text-muted-foreground',
              )}
              key={venue.market}
              title={result?.error ?? undefined}
            >
              <span
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-[5px] bg-raised text-[11px] font-bold',
                  blocked && 'opacity-60 grayscale',
                )}
              >
                {icon ? (
                  <img alt="" className="size-full object-cover" src={icon} />
                ) : (
                  venue.label.slice(0, 1)
                )}
              </span>
              <span className="min-w-0 flex-1 truncate">{venue.label}</span>
              {/* The venue picker's own mark, shared rather than restyled:
                  this row and that menu say the identical thing about the
                  identical venue. */}
              {result?.desktopOnly && <DesktopOnlyBadge />}
              {!result?.desktopOnly && result?.error && (
                <span className="shrink-0 text-xs text-caution">
                  {t('predictionCategories.venueError')}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function CategoryRow({
  active,
  count,
  icon: Icon,
  label,
  onSelect,
}: {
  active: boolean
  /** `null` while the sample is still arriving: the row draws, the tally does not. */
  count: number | null
  icon: LucideIcon
  label: string
  onSelect: () => void
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        'flex h-[34px] shrink-0 items-center gap-2.5 rounded-chip px-2.5 text-left text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active
          ? 'bg-raised text-foreground'
          : 'text-muted-foreground hover:text-foreground',
      )}
      onClick={onSelect}
      type="button"
    >
      <Icon className="size-[17px] shrink-0" />
      <span className="min-w-0 flex-1 truncate capitalize">{label}</span>
      {count === null ? (
        <Shimmer className="h-2.5 w-4 shrink-0" />
      ) : (
        <span className="shrink-0 font-mono text-xs font-normal tabular-nums">
          {count}
        </span>
      )}
    </button>
  )
}
