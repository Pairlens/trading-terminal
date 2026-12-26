// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every answer in a race, ranked: who is winning, and by how much.
 *
 * The event screen lists a race market by market, which is right for reading
 * one question and wrong for reading a field. Here an answer is one bar, as
 * long as it is likely.
 *
 * **The event travels on the overlay**, as it does for the event screen: both
 * surfaces that open this one already hold it, and a second fetch could
 * disagree with the row that was pressed.
 *
 * **The row is Yes, its key at the end is No.** Backing an answer is what a
 * finger on its bar means. Taking the other side is as ordinary a move, so it
 * keeps a full-size key of its own, far from the bar's end.
 *
 * **Nothing here ticks.** Prices are the venue's board on a 60s window, so
 * the rows hold still while they are read and the ranking cannot reshuffle
 * under a finger. The live number is on the chart the tap lands on.
 */
import {
  Fragment,
  memo,
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { FilterField } from '../primitives/filter-field'
import { FullScreenOverlay } from '../primitives/full-screen-overlay'
import { BigButton } from '../primitives/phone-kit'
import { ScreenNote } from '../primitives/screen-note'
import { PRESS } from '../primitives/press'
import { useOpenPredictionOutcome } from '../lib/use-open-prediction-outcome'
import { useMobileFocus } from '../mobile-focus-context'
import { filterRunners, isCheapTail, rankRunners } from '../lib/outcome-ladder'
import type { MobileOverlay } from '../mobile-focus-context'
import type { PredictionOutcomeSummary } from '@pairlens/shared/instrument-types'
import type { PredictionRunner } from '@/lib/predictions/race'
import {
  eventOverround,
  hasOneWinner,
  runnerPrice,
  runnersOf,
} from '@/lib/predictions/race'
import { nameFitsBar } from '@/lib/predictions/odds-lines'
import { formatPredictionPrice } from '@/lib/format-price'
import { normalizePairKey } from '@/lib/pairs'

/** More rows with every press of the button under them. */
const PAGE_SIZE = 40
/** Never fewer than this, however cheap they are. */
const LEAST = 8
/** Below this many runners a filter field is chrome nobody needs. */
const FILTER_ABOVE = 12
/** Under this an answer is part of the tail, and the button says so. */
const TAIL_PRICE = 0.05

export default memo(function OutcomeLadderScreen({
  overlay,
  onClose,
}: {
  overlay: Extract<MobileOverlay, { kind: 'predictionLadder' }>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { event, venue, venueLabel } = overlay
  const { focusedPair } = useMobileFocus()
  const openOutcome = useOpenPredictionOutcome()

  const [query, setQuery] = useState('')
  const wanted = useDeferredValue(query.trim().toLowerCase())
  const [pages, setPages] = useState(0)

  const runners = useMemo(() => runnersOf(event), [event])
  const oneWinner = hasOneWinner(event)
  const overround = useMemo(
    () => (oneWinner ? eventOverround(runners) : null),
    [oneWinner, runners],
  )
  const sorted = useMemo(
    () => rankRunners(filterRunners(runners, wanted)),
    [runners, wanted],
  )
  // The ones with a chance first. The tail is a press away, and a search
  // shows whatever it found.
  const contenders = sorted.filter(
    (runner) => !runner.settled && (runnerPrice(runner) ?? 0) >= TAIL_PRICE,
  ).length
  const shown = wanted
    ? sorted.length
    : Math.min(Math.max(contenders, LEAST), PAGE_SIZE) + pages * PAGE_SIZE
  const firstDecided = sorted.findIndex((runner) => runner.settled)
  const visible = sorted.slice(0, shown)
  const hidden = sorted.slice(shown)
  // The favourite's bar fills the row, and the rest are measured against it.
  const longest = Math.max(0.35, runnerPrice(sorted[0] ?? runners[0]) ?? 0)

  const active = normalizePairKey(focusedPair)
  const select = useCallback(
    (runner: PredictionRunner, leg: PredictionOutcomeSummary) =>
      openOutcome(venue, event, runner.market, leg),
    [event, openOutcome, venue],
  )

  return (
    <FullScreenOverlay onBack={onClose} title={event.title}>
      <div className="px-4">
        <p className="pb-2.5 text-sm leading-snug text-quiet">
          {t('mobile.predictions.ladderLine', {
            count: runners.length,
            venue: venueLabel,
          })}
          {overround ? (
            <span className="mt-1 flex justify-between gap-3">
              {t('eventHeader.overroundLabel')}
              <span className="font-mono text-foreground tabular-nums">
                {`${(overround.total * 100).toFixed(1)}%`}
              </span>
            </span>
          ) : null}
          {oneWinner ? null : (
            <span className="mt-1 block">{t('eventHeader.severalCanWin')}</span>
          )}
        </p>

        {runners.length > FILTER_ABOVE ? (
          <FilterField
            className="mb-2.5"
            label={t('outcomeLadder.filterPlaceholder', {
              count: runners.length,
            })}
            onChange={setQuery}
            value={query}
          />
        ) : null}

        {visible.length === 0 ? (
          wanted ? (
            <ScreenNote title={t('outcomeLadder.noMatches')} />
          ) : (
            <ScreenNote
              body={t('outcomeLadder.emptyBody')}
              title={t('outcomeLadder.emptyTitle')}
            />
          )
        ) : (
          <ol className="grid gap-1.5">
            {visible.map((runner, index) => (
              <Fragment key={runner.yes.pairKey}>
                {index === firstDecided && (
                  <li className="pt-3 pb-1 text-[15px] font-semibold">
                    {t('outcomeLadder.decided')}
                  </li>
                )}
                <LadderRow
                  activeKey={active}
                  first={index === 0 && !wanted}
                  longest={longest}
                  onSelect={select}
                  rank={index + 1}
                  runner={runner}
                />
              </Fragment>
            ))}
          </ol>
        )}

        {hidden.length > 0 ? (
          <BigButton
            className="mt-2.5 bg-card text-base"
            onClick={() => setPages((n) => n + 1)}
          >
            {isCheapTail(hidden, TAIL_PRICE)
              ? t('mobile.predictions.tailBelow', {
                  count: hidden.length,
                  price: formatPredictionPrice(TAIL_PRICE),
                })
              : t('outcomeLadder.showMore', {
                  count: Math.min(PAGE_SIZE, hidden.length),
                })}
          </BigButton>
        ) : null}
      </div>
    </FullScreenOverlay>
  )
})

/** What the bars have to fill on a 402px screen: the row without its No. */
const BOX = 306

const LadderRow = memo(function LadderRow({
  runner,
  rank,
  first,
  longest,
  activeKey,
  onSelect,
}: {
  runner: PredictionRunner
  rank: number
  first: boolean
  /** The chance that fills the row. */
  longest: number
  /** The leg the shell is on, normalized. Either side of a row can be it. */
  activeKey: string
  onSelect: (runner: PredictionRunner, leg: PredictionOutcomeSummary) => void
}) {
  const { t } = useTranslation()
  const price = runnerPrice(runner)
  const change = runner.yes.change24h
  const { no } = runner
  const noPrice = no
    ? (no.price ?? no.ask ?? (price === null ? null : 1 - price))
    : null
  const yesOn = normalizePairKey(runner.yes.pairKey) === activeKey
  const noOn = no !== null && normalizePairKey(no.pairKey) === activeKey

  const width = Math.max(2, Math.min(76, ((price ?? 0) / longest) * 76))
  const inside = first && nameFitsBar(runner.label, (width / 100) * BOX - 34)

  return (
    <li className="flex items-stretch gap-1.5">
      <button
        aria-current={yesOn || undefined}
        className="pl-press-row relative flex h-[62px] min-w-0 flex-1 items-center gap-3 pl-3.5 text-left"
        disabled={price === null}
        onClick={() => onSelect(runner, runner.yes)}
        type="button"
        {...PRESS}
      >
        <i
          aria-hidden
          className={cn(
            'absolute inset-y-0 left-0 rounded-board',
            first
              ? 'bg-asset-prediction'
              : 'bg-[color-mix(in_oklab,var(--asset-prediction)_34%,var(--card))]',
          )}
          style={{ width: `${width.toFixed(1)}%` }}
        />
        <span
          className={cn(
            'relative w-[22px] shrink-0 font-mono text-sm tabular-nums',
            first ? 'text-ink' : 'text-foreground/70',
          )}
        >
          {rank}
        </span>
        <span
          className={cn('relative min-w-0 flex-1', inside && 'text-ink')}
          style={
            first && !inside
              ? { marginLeft: `max(0px, calc(${width.toFixed(1)}% - 34px))` }
              : undefined
          }
        >
          <span className="line-clamp-2 font-display text-[19px] leading-none font-semibold tracking-[-0.04em]">
            {runner.label}
          </span>
          {change !== undefined && change !== 0 ? (
            <span
              className={cn(
                'mt-1 block font-mono text-[13px] leading-none tabular-nums',
                inside ? 'text-ink' : change > 0 ? 'text-up' : 'text-down',
              )}
            >
              {`${change > 0 ? '+' : '-'}${formatPredictionPrice(Math.abs(change))}`}
            </span>
          ) : null}
        </span>
        <span
          className={cn(
            'relative shrink-0 font-display text-[22px] leading-none font-semibold tracking-[-0.04em] tabular-nums',
            yesOn && 'underline decoration-2 underline-offset-4',
          )}
        >
          {price === null ? '--' : formatPredictionPrice(price)}
        </span>
      </button>
      {/* Off rather than gone when the venue quotes no other side: the rows
          keep their shape, and a missing key would read as a fault. */}
      <button
        aria-current={noOn || undefined}
        className={cn(
          'pl-press flex w-[54px] shrink-0 flex-col items-center justify-center gap-1 rounded-board text-[13px] leading-none disabled:opacity-40',
          noOn ? 'bg-solid text-solid-foreground' : 'bg-well text-quiet',
        )}
        disabled={noPrice === null}
        onClick={() => (no ? onSelect(runner, no) : undefined)}
        type="button"
        {...PRESS}
      >
        {t('outcomeLadder.columns.no')}
        <span
          className={cn(
            'font-mono text-sm font-medium tabular-nums',
            !noOn && 'text-foreground',
          )}
        >
          {noPrice === null ? '--' : formatPredictionPrice(noPrice)}
        </span>
      </button>
    </li>
  )
})
