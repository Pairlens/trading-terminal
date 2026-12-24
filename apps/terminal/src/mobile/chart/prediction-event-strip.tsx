// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the odds are about: the answer on the chart and when it is settled, in
 * the row under the big number. Pressing it opens the event.
 *
 * The question itself is in the chip on top and on the event's own page. The
 * number is the big one right above, so it is not here again.
 */
import { memo, useCallback } from 'react'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PRESS } from '../primitives/press'
import { useMobileActions, useMobileFocus } from '../mobile-focus-context'
import { predictionIdentity } from '../lib/prediction-identity'
import { track } from '@/lib/analytics-events'
import { usePredictionEventContext } from '@/hooks/use-prediction-event'
import { formatResolutionDate } from '@/lib/format-time'
import { binarySideOf } from '@/lib/predictions/event-labels'

export default memo(function PredictionLine() {
  const { t } = useTranslation()
  const { focusedInstrument, focusedVenue } = useMobileFocus()
  const { pushOverlay } = useMobileActions()
  const context = usePredictionEventContext(focusedInstrument, focusedVenue)
  const identity = predictionIdentity(context)

  const event = identity?.event ?? null
  const venue = identity?.venue
  const venueLabel = identity?.venueLabel
  const open = useCallback(() => {
    if (!event || !venue || !venueLabel) return
    track('mobile_prediction_surface_opened', {
      surface: 'event',
      source: 'chart_strip',
    })
    pushOverlay({ kind: 'predictionEvent', event, venue, venueLabel })
  }, [event, pushOverlay, venue, venueLabel])

  if (!identity) return <span className="flex-1" />

  const answer = context.outcome?.label
  // "Yes" says nothing without its question. The name of a runner does.
  const name =
    answer && binarySideOf(answer) === null ? answer : identity.question
  const body = (
    <>
      <span className="flex items-center gap-1">
        <span className="truncate font-display text-[18px] leading-[1.15] font-semibold tracking-[-0.035em]">
          {name}
        </span>
        {event ? (
          <ChevronRight
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
        ) : null}
      </span>
      {identity.resolvesAt !== undefined ? (
        <span className="mt-0.5 truncate text-[13px] text-muted-foreground">
          {t('mobile.predictions.resolvesShort', {
            date: formatResolutionDate(identity.resolvesAt),
          })}
        </span>
      ) : null}
    </>
  )
  const box =
    'flex h-full min-w-0 flex-1 flex-col justify-center pl-1 pr-2 text-left'

  // Not a button while there is no event to open: still loading, not found, or
  // a venue that only answers a desktop app.
  return event ? (
    <button
      className={`pl-press ${box}`}
      onClick={open}
      type="button"
      {...PRESS}
    >
      {body}
    </button>
  ) : (
    <div className={box}>{body}</div>
  )
})
