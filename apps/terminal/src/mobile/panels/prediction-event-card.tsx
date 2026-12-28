// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One event in the list of them: the question, when it is settled, and its
 * leading answers as bars.
 *
 * The heading opens the event with every market in it. A bar opens the desk on
 * that answer, which is why the bars are the tap targets and not the card.
 *
 * Three answers at most. A field of thirty candidates drawn in full puts the
 * rest of the board out of reach; how many there are is said in the heading.
 *
 * Nothing here streams. The board is fetched on a 60s window, and thirty
 * sockets' worth of ticks for numbers somebody is scanning buys nothing.
 */
import { memo, useMemo } from 'react'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { openFrom } from '../lib/open-from'
import { eventEndMs, eventWhen } from '../lib/prediction-preview'
import { OutcomeBars } from '../primitives/outcome-bars'
import { PRESS } from '../primitives/press'
import type { CSSProperties, MouseEvent } from 'react'
import type { PredictionEventRow } from '../lib/prediction-preview'
import type { OpenPredictionOutcome } from '../lib/use-open-prediction-outcome'
import { EventThumbnail } from '@/components/predictions/event-pieces'
import { formatCompactUsd } from '@/lib/format-price'
import { byProbability, runnerPrice, runnersOf } from '@/lib/predictions/race'

const SHOWN = 3
/** What is in a card without its bars, and what each bar adds. */
const HEAD_H = 86
const BAR_H = 47

export const PredictionEventCard = memo(function PredictionEventCard({
  row,
  showVenue = false,
  onOutcome,
  onOpenEvent,
}: {
  row: PredictionEventRow
  /** Name the venue: only worth the room when two of them are listed. */
  showVenue?: boolean
  onOutcome: OpenPredictionOutcome
  onOpenEvent: (row: PredictionEventRow) => void
}) {
  const { t } = useTranslation()
  const { event } = row
  const runners = useMemo(() => runnersOf(event), [event])
  const leading = useMemo(
    () => byProbability(runners).slice(0, SHOWN),
    [runners],
  )

  const facts = [
    eventWhen(t, eventEndMs(event)),
    runners.length > SHOWN
      ? t('mobile.predictions.runnerCount', { count: runners.length })
      : null,
    event.volume !== undefined && event.volume > 0
      ? t('events.volume', { value: formatCompactUsd(event.volume) })
      : null,
    showVenue ? row.label : null,
  ].filter(Boolean)

  const open = (press: MouseEvent<HTMLElement>) => {
    openFrom(press.currentTarget.closest('article') ?? press.currentTarget)
    onOpenEvent(row)
  }

  return (
    <article
      className="pl-far rounded-[20px] bg-card p-3.5 pb-4"
      style={
        { '--far': `${HEAD_H + leading.length * BAR_H}px` } as CSSProperties
      }
    >
      <button
        className="pl-press-row mb-3 flex w-full items-center gap-3 text-left"
        onClick={open}
        type="button"
        {...PRESS}
      >
        <EventThumbnail
          className="size-11 rounded-xl"
          imageUrl={event.imageUrl}
        />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-3 font-display text-[19px] leading-[1.05] font-semibold tracking-[-0.04em] text-balance">
            {event.title}
          </span>
          <span className="mt-1 flex flex-wrap gap-x-3 text-[13px] leading-snug text-quiet">
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-quiet" />
      </button>
      <OutcomeBars
        items={leading.map((runner) => ({
          key: runner.yes.pairKey,
          label: runner.label,
          price: runnerPrice(runner),
          onPress: () =>
            onOutcome(row.market, event, runner.market, runner.yes),
        }))}
      />
    </article>
  )
})
