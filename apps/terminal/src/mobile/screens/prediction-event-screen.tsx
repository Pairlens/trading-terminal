// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One event in full: the question as the headline, and under it every market
 * with its Yes and its No.
 *
 * The desktop opens a dialog; a phone opens a screen. Both read the event the
 * surface behind them already fetched, so opening this costs no request and
 * cannot disagree with the card it came from.
 *
 * Every market, every outcome, uncapped: this is the screen the caps
 * elsewhere defer to. A long field can be read as a ranking instead, which is
 * the ladder's job.
 *
 * Yes and No split one bar by their price. It is the same fact twice, and the
 * second time nobody has to read it.
 */
import { memo, useCallback, useMemo } from 'react'
import { ListOrdered } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { FullScreenOverlay } from '../primitives/full-screen-overlay'
import { OutcomeBars } from '../primitives/outcome-bars'
import { BigButton } from '../primitives/phone-kit'
import { PRESS } from '../primitives/press'
import { useFillingIn } from '../lib/use-filling-in'
import { useOpenPredictionOutcome } from '../lib/use-open-prediction-outcome'
import { eventEndMs, eventWhen } from '../lib/prediction-preview'
import { PredictionRules } from '../panels/prediction-rules'
import { useMobileActions } from '../mobile-focus-context'
import type { CSSProperties } from 'react'
import type { MobileOverlay } from '../mobile-focus-context'
import type {
  PredictionMarketSummary,
  PredictionOutcomeSummary,
} from '@pairlens/shared/instrument-types'
import { track } from '@/lib/analytics-events'
import { fitTitle } from '@/lib/fit-title'
import { formatCompactUsd, formatPredictionPrice } from '@/lib/format-price'
import { predictionCategoryLabel } from '@/lib/predictions/category-display'
import { binarySideOf, shortLabelOf } from '@/lib/predictions/event-labels'
import { formatProbability } from '@/lib/predictions/odds-lines'
import { byProbability, isRaceEvent, runnersOf } from '@/lib/predictions/race'

/** For the markets nobody has scrolled to: an exact score has five hundred. */
const MARKET_H = { '--far': '126px' } as CSSProperties
/** What a tall phone shows under the question when the screen opens. */
const FIRST = 6

const priceOf = (outcome: PredictionOutcomeSummary | undefined) =>
  outcome?.price ?? outcome?.ask ?? null

export default memo(function PredictionEventScreen({
  overlay,
  onClose,
}: {
  overlay: Extract<MobileOverlay, { kind: 'predictionEvent' }>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const openOutcome = useOpenPredictionOutcome()
  const { pushOverlay } = useMobileActions()
  const { event, venue, venueLabel } = overlay
  // A field, not a pair of legs. `isRaceEvent` is structural (more than two
  // tradeable answers), so a scalar strike ladder and a field of candidates
  // both qualify, which is the point: both are unreadable market by market.
  const runners = useMemo(() => runnersOf(event), [event])
  const isRace = isRaceEvent(event)
  const openLadder = useCallback(() => {
    track('mobile_prediction_surface_opened', {
      surface: 'ladder',
      source: 'event_screen',
    })
    pushOverlay({ kind: 'predictionLadder', event, venue, venueLabel })
  }, [event, pushOverlay, venue, venueLabel])

  // Likeliest first, and what is already decided after what still trades.
  const markets = useMemo(
    () =>
      event.markets.length > 1
        ? byProbability(runners).map((runner) => runner.market)
        : event.markets,
    [event, runners],
  )
  const shown = useFillingIn(markets.length, FIRST)
  const facts = [
    eventWhen(t, eventEndMs(event)),
    event.volume !== undefined && event.volume > 0
      ? `${t('events.volumeLabel')} ${formatCompactUsd(event.volume)}`
      : null,
    isRace
      ? t('mobile.predictions.runnerCount', { count: runners.length })
      : null,
  ].filter(Boolean)

  return (
    <FullScreenOverlay
      actions={
        event.category ? predictionCategoryLabel(t, event.category) : undefined
      }
      onBack={onClose}
      title={venueLabel}
    >
      <div className="px-4">
        <h3
          className="mt-1.5 -ml-0.5 font-display leading-[0.93] font-bold tracking-[-0.06em] text-balance break-words"
          style={{
            fontSize: fitTitle(event.title, {
              size: 50,
              width: Math.min(window.innerWidth, 480) - 32,
              height: 190,
              leading: 0.93,
            }),
          }}
        >
          {event.title}
        </h3>
        <p className="mt-3 flex flex-wrap gap-x-4 text-[14.5px] leading-snug text-quiet">
          {facts.map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
        </p>

        {isRace ? (
          <BigButton className="mt-3.5 h-12 text-base" onClick={openLadder}>
            <ListOrdered aria-hidden className="size-[19px]" />
            {t('mobile.predictions.rankOutcomes', { count: runners.length })}
          </BigButton>
        ) : null}

        <div className="mt-2">
          {markets.slice(0, shown).map((market) => (
            <MarketBlock
              eventTitle={event.title}
              key={market.id}
              many={markets.length}
              market={market}
              onOutcome={(outcome) =>
                openOutcome(venue, event, market, outcome)
              }
              venueLabel={venueLabel}
            />
          ))}
        </div>
      </div>
    </FullScreenOverlay>
  )
})

function MarketBlock({
  market,
  eventTitle,
  many,
  venueLabel,
  onOutcome,
}: {
  market: PredictionMarketSummary
  eventTitle: string
  /** How many markets the event has. Alone, a market needs no name. */
  many: number
  venueLabel: string
  onOutcome: (outcome: PredictionOutcomeSummary) => void
}) {
  const { t } = useTranslation()
  const yes = market.outcomes.find((o) => binarySideOf(o.label) === 'yes')
  const no = market.outcomes.find((o) => binarySideOf(o.label) === 'no')
  const chance = priceOf(yes)
  const name = shortLabelOf(market, eventTitle, many)
  const volume =
    many > 1 && market.volume !== undefined && market.volume > 0
      ? t('events.volume', { value: formatCompactUsd(market.volume) })
      : null

  return (
    <section className="pl-far py-3" style={MARKET_H}>
      {name || chance !== null ? (
        <div className="mb-2 flex items-end justify-between gap-3">
          <h4 className="min-w-0 pb-0.5 font-display text-[19px] leading-[1.08] font-semibold tracking-[-0.035em] text-pretty">
            {name ?? t('outcomeLadder.columns.yes')}
            {volume ? (
              <span className="mt-1 block font-text text-[13px] leading-none font-normal tracking-normal text-quiet">
                {volume}
              </span>
            ) : null}
          </h4>
          {chance !== null ? (
            <span className="shrink-0 font-display text-[26px] leading-none font-semibold tracking-[-0.05em] tabular-nums">
              {formatProbability(chance)}
            </span>
          ) : null}
        </div>
      ) : null}

      {yes && no && market.outcomes.length === 2 ? (
        <div className="flex gap-[5px]">
          <SideKey
            chance={chance}
            className="bg-asset-prediction text-ink"
            onPress={() => onOutcome(yes)}
            outcome={yes}
          />
          <SideKey
            chance={chance === null ? null : 1 - chance}
            className="bg-raised"
            onPress={() => onOutcome(no)}
            outcome={no}
          />
        </div>
      ) : (
        <OutcomeBars
          items={[...market.outcomes]
            .sort((a, b) => (priceOf(b) ?? -1) - (priceOf(a) ?? -1))
            .map((outcome) => ({
              key: outcome.pairKey,
              label: outcome.label,
              price: priceOf(outcome),
              onPress: () => onOutcome(outcome),
            }))}
        />
      )}
      {/* What settles this market, in the venue's own words. Per market and
          not per event: a race's markets each resolve on their own terms, and
          one shared block would be a claim about markets it does not
          describe. */}
      <PredictionRules
        className="mt-2"
        rules={market.rules}
        venueLabel={venueLabel}
      />
    </section>
  )
}

/** One side of a market, as wide as it is likely, and never too thin to hit. */
function SideKey({
  outcome,
  chance,
  className,
  onPress,
}: {
  outcome: PredictionOutcomeSummary
  chance: number | null
  className: string
  onPress: () => void
}) {
  const share = Math.max(28, Math.min(72, (chance ?? 0.5) * 100))
  return (
    <button
      className={`pl-press flex h-[50px] min-w-0 items-center justify-between gap-2 rounded-[13px] px-3.5 text-[15.5px] font-semibold ${className}`}
      onClick={onPress}
      style={{ flex: `${share.toFixed(0)} 1 0` }}
      type="button"
      {...PRESS}
    >
      <span className="min-w-0 truncate">{outcome.label}</span>
      <span className="shrink-0 font-display text-lg leading-none font-semibold tracking-[-0.04em] tabular-nums">
        {outcome.price !== undefined
          ? formatPredictionPrice(outcome.price)
          : '--'}
      </span>
    </button>
  )
}
