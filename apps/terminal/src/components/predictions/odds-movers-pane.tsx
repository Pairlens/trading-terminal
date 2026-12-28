// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The questions that changed their mind in the last day.
 *
 * The move is stated the way a prediction market reads it: in POINTS, not in
 * percent and not in cents. A contract going from 64 to 78 moved fourteen
 * points; calling that "+21.9%" is arithmetically true and useless, because
 * the thing being measured is a probability and probabilities are compared by
 * subtraction.
 *
 * Every row leads with its EVENT. A rail titled from the market printed
 * "Harry Kane", "December 31" and "↓ 65,000" — three true strings, none of
 * which names a question — so the market's own label now rides along as a
 * muted qualifier and only when it adds something.
 *
 * Venues that do not publish a 24h move are excluded and NAMED in the footer.
 * Leaving them in silently would make a venue that publishes nothing look like
 * a venue where nothing happened, which is the one wrong answer this pane can
 * give.
 */
import { useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { TrendingUp } from 'lucide-react'

import { cn } from '@pairlens/ui'

import { OddsMoversSkeleton } from './prediction-skeletons'
import { MoverHover } from '@/components/movers-preview/mover-hover'
import { OddsCard } from '@/components/movers-preview/odds-card'
import { PaneEmpty, PaneFootnote } from '@/components/panes/pane-primitives'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { SkeletonStatus } from '@/components/panes/pane-skeletons'
import {
  usePredictionEvents,
  usePredictionVenues,
} from '@/hooks/use-prediction-events'
import { useSilentVenueMessage } from '@/hooks/use-silent-venue-message'
import { collectOddsMovers, formatMovePoints } from '@/lib/predictions/movers'
import { useDiscoveryCategory } from '@/lib/predictions/discovery-filter-store'
import { usePredictionSelect } from '@/lib/predictions/navigate'

/** Rows before the rail stops being a summary. */
const MAX_ROWS = 20

/**
 * It lights up to the edge of the column, corners and all, so the rule between
 * two rows is drawn inside it and makes way for the one that is lit.
 */
const ROW = [
  'relative -mx-2 block w-[calc(100%+1rem)] rounded-chip px-2 py-2.5 text-left outline-none transition-colors',
  'hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
  'before:absolute before:inset-x-2 before:top-0 before:h-px before:bg-(--pane-rule) first:before:hidden',
  'data-look:before:hidden [[data-look]+&]:before:hidden',
].join(' ')

export function OddsMoversPane() {
  const { t } = useTranslation()
  const venues = usePredictionVenues()
  const category = useDiscoveryCategory()
  const select = usePredictionSelect()
  const list = useRef<HTMLDivElement>(null)

  const { data, isLoading } = usePredictionEvents({
    venues,
    query: '',
    category: null,
  })
  useSilentVenueMessage(data)

  const { rows, venuesWithoutChange } = useMemo(
    () => collectOddsMovers(data, { category, limit: MAX_ROWS }),
    [data, category],
  )

  if (venues.length === 0) {
    return (
      <PaneEmpty
        body={t('events.noVenuesBody')}
        icon={TrendingUp}
        title={t('events.noVenuesTitle')}
      />
    )
  }

  const footer =
    venuesWithoutChange.length > 0 ? (
      <PaneFootnote className="leading-relaxed">
        {t('oddsMovers.noChangeFrom', {
          venues: venuesWithoutChange.join(', '),
        })}
      </PaneFootnote>
    ) : null

  // The rail's own shape, with the questions and the moves taken out. The
  // subtitle rides along because it is furniture: it names what the rail will
  // rank, and it is true before the first venue answers.
  if (isLoading && rows.length === 0) {
    return (
      <div aria-busy className="flex h-full flex-col">
        <PaneHeaderMetric>{t('oddsMovers.subtitle')}</PaneHeaderMetric>
        <div className="min-h-0 flex-1 overflow-hidden">
          <SkeletonStatus label={t('oddsMovers.loadingTitle')} />
          <OddsMoversSkeleton />
        </div>
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1">
          <PaneEmpty
            body={t('oddsMovers.emptyBody')}
            icon={TrendingUp}
            title={t('oddsMovers.emptyTitle')}
          />
        </div>
        {footer}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      {/* What the rail ranks, said once in the pane's own header row rather
          than as a strip of chrome above the rows. */}
      <PaneHeaderMetric>{t('oddsMovers.subtitle')}</PaneHeaderMetric>
      <MoverHover kind="odds" list={list}>
        {(key) => {
          const row = rows.find((one) => one.key === key)
          return row && <OddsCard row={row} />
        }}
      </MoverHover>
      <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2" ref={list}>
        {rows.map((row) => {
          const up = row.change > 0
          return (
            <button
              className={ROW}
              data-peek={row.key}
              data-peek-link
              key={row.key}
              onClick={() =>
                select.select({
                  venue: row.market,
                  event: row.event,
                  market: row.marketSummary,
                  pairKey: row.outcome.pairKey,
                  label: row.outcome.label,
                })
              }
              type="button"
            >
              <span className="flex items-start justify-between gap-3 text-[13.5px] leading-[1.25] font-medium">
                <span className="line-clamp-2 min-w-0">
                  {row.title}
                  {row.qualifier && (
                    <span className="text-muted-foreground">
                      {' '}
                      {row.qualifier}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    'shrink-0 font-mono font-semibold whitespace-nowrap tabular-nums',
                    up ? 'text-up' : 'text-down',
                  )}
                >
                  {formatMovePoints(row.previous, row.price)}
                </span>
              </span>
              <MoveTrack from={row.previous} to={row.price} up={up} />
            </button>
          )
        })}
      </div>
      {footer}
    </div>
  )
}

/** Nothing to certain, left to right: where it was, and where it stands. */
function MoveTrack({
  from,
  to,
  up,
}: {
  from: number
  to: number
  up: boolean
}) {
  const percent = (value: number) => `${(value * 100).toFixed(1)}%`
  return (
    <span
      aria-hidden
      className="relative mx-1.5 mt-2.5 mb-1 block h-1.5 rounded-full bg-raised"
    >
      <span
        className={cn(
          'absolute inset-y-0 rounded-full',
          up ? 'bg-up/40' : 'bg-down/40',
        )}
        style={{
          left: percent(Math.min(from, to)),
          width: percent(Math.abs(to - from)),
        }}
      />
      <span
        className={cn(
          'absolute -top-[3px] -ml-1.5 size-3 rounded-full transition-[left] duration-500',
          up ? 'bg-up' : 'bg-down',
        )}
        style={{ left: percent(to) }}
      />
    </span>
  )
}
