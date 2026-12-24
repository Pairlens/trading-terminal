// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which answer this ticket is sizing, and every other one.
 *
 * A prediction pair is a question, and a question has between two and a
 * hundred and twenty-eight answers. The ticket can only ever size one of them,
 * so this says WHICH, and makes swapping it a tap rather than a trip back to
 * the chart: a row of answers that scrolls, and under it Yes and No with what
 * each costs. The favourites lead, and the tail lives behind the ladder
 * screen, which is the same surface the chart's own strip opens.
 *
 * Renders nothing until the venue has returned the field. There is no useful
 * half-state: with no answers there is nothing to switch between, and the
 * question above already names the one the ticket is on.
 */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { ListOrdered } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { PRESS } from '../primitives/press'
import { useMobileActions, useMobileFocus } from '../mobile-focus-context'
import { useOpenPredictionOutcome } from '../lib/use-open-prediction-outcome'
import { rankRunners } from '../lib/outcome-ladder'
import type { PredictionOutcomeSummary } from '@pairlens/shared/instrument-types'
import type { PredictionRunner } from '@/lib/predictions/race'
import { track } from '@/lib/analytics-events'
import { usePredictionEventContext } from '@/hooks/use-prediction-event'
import { formatPredictionPrice } from '@/lib/format-price'
import { normalizePairKey } from '@/lib/pairs'
import { runnerPrice } from '@/lib/predictions/race'

/** Answers inline before the ladder takes over. Enough to fill 402px twice. */
const INLINE = 8

export function PredictionOutcomeStrip() {
  const { t } = useTranslation()
  const { focusedInstrument, focusedPair, focusedVenue } = useMobileFocus()
  const { pushOverlay } = useMobileActions()
  const openOutcome = useOpenPredictionOutcome()
  const context = usePredictionEventContext(focusedInstrument, focusedVenue)

  const event = context.event
  const openLadder = useCallback(() => {
    if (!event) return
    track('mobile_prediction_surface_opened', {
      surface: 'ladder',
      source: 'trade_ticket',
    })
    pushOverlay({
      kind: 'predictionLadder',
      event,
      venue: context.venue,
      venueLabel: context.venueLabel,
    })
  }, [context.venue, context.venueLabel, event, pushOverlay])

  if (!event || context.runners.length < 2) return null

  const active = normalizePairKey(focusedPair)
  const isActive = (outcome: PredictionOutcomeSummary | null) =>
    outcome !== null && normalizePairKey(outcome.pairKey) === active
  const runners = context.runners
  const current =
    runners.find((r) => isActive(r.yes)) ??
    runners.find((r) => isActive(r.no)) ??
    null
  // One market with two outcomes: they ARE the two sides, and a row of answers
  // would only say the same two words again.
  const twoSided =
    runners.length === 2 && runners[0]?.market === runners[1]?.market
  const legs = twoSided
    ? runners.map((r) => r.yes)
    : current?.no
      ? [current.yes, current.no]
      : []

  return (
    <div className="grid grid-cols-1 gap-2">
      {twoSided ? null : (
        <div className="flex items-center gap-2">
          <div className="-ml-4 flex min-w-0 flex-1 gap-1.5 overflow-x-auto overscroll-x-contain pl-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {rankRunners(runners)
              .slice(0, INLINE)
              .map((runner) => (
                <Answer
                  active={runner === current}
                  key={runner.yes.pairKey}
                  onSelect={() =>
                    openOutcome(context.venue, event, runner.market, runner.yes)
                  }
                  runner={runner}
                />
              ))}
          </div>
          <button
            aria-label={t('mobile.predictions.rankOutcomes', {
              count: runners.length,
            })}
            className="pl-press flex size-11 shrink-0 items-center justify-center rounded-xl bg-well text-foreground"
            onClick={openLadder}
            type="button"
            {...PRESS}
          >
            <ListOrdered aria-hidden className="size-5" />
          </button>
        </div>
      )}
      {legs.length === 2 ? (
        <div className="grid grid-cols-2 gap-2">
          {legs.map((leg) => (
            <Leg
              key={leg.pairKey}
              label={leg.label}
              on={isActive(leg)}
              onPress={() => {
                const home =
                  (twoSided ? runners.find((r) => r.yes === leg) : current) ??
                  null
                if (home) openOutcome(context.venue, event, home.market, leg)
              }}
              price={priceOf(leg)}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** What taking it costs: the ask, or the last price where nobody asks. */
function priceOf(outcome: PredictionOutcomeSummary): number | null {
  const price = outcome.ask ?? outcome.price
  return typeof price === 'number' && price > 0 && price <= 1 ? price : null
}

function Leg({
  label,
  on,
  onPress,
  price,
}: {
  label: string
  on: boolean
  onPress: () => void
  price: number | null
}) {
  return (
    <button
      aria-pressed={on}
      className={cn(
        'pl-press flex h-[54px] min-w-0 items-center justify-center gap-2.5 rounded-board px-3 font-display text-[19px] leading-none font-semibold tracking-[-0.02em]',
        on ? 'bg-asset-prediction text-ink' : 'bg-well text-quiet',
      )}
      onClick={onPress}
      type="button"
      {...PRESS}
    >
      <span className="truncate">{label}</span>
      {price === null ? null : (
        <span className="shrink-0 tabular-nums">
          {formatPredictionPrice(price)}
        </span>
      )}
    </button>
  )
}

function Answer({
  runner,
  active,
  onSelect,
}: {
  runner: PredictionRunner
  active: boolean
  onSelect: () => void
}) {
  const price = runnerPrice(runner)
  return (
    <button
      aria-current={active || undefined}
      className={cn(
        'pl-press flex h-11 max-w-[220px] shrink-0 items-center gap-2 rounded-xl px-3.5 text-[15px] font-medium',
        active ? 'bg-raised text-foreground' : 'bg-well text-quiet',
      )}
      onClick={onSelect}
      type="button"
      {...PRESS}
    >
      <span className="min-w-0 truncate">{runner.label}</span>
      <span
        className={cn(
          'shrink-0 font-display font-semibold tracking-[-0.03em] tabular-nums',
          active && 'text-asset-prediction-text',
        )}
      >
        {price === null ? '--' : formatPredictionPrice(price)}
      </span>
    </button>
  )
}
