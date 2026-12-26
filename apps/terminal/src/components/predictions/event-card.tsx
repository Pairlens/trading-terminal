// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One question on the event board: its picture, its last month, and its
 * answers as bars you can press.
 *
 * A yes-or-no question and a race of 128 are the same card. Both come down to
 * a few answers and how likely each one is, so both draw them the same way:
 * the bar is the probability, the number says it exactly, and the points
 * beside it are what changed since yesterday. A race shows its leaders and
 * offers the rest.
 *
 * Pressing the question opens the question. Pressing an answer opens it with
 * that answer picked. The headline never takes a side on the reader's behalf.
 */
import { memo, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'

import { cn } from '@pairlens/ui'

import { EventThumbnail } from './event-pieces'
import { OddsChart } from './odds-chart'
import type { BoardEvent, BoardSort } from '@/lib/predictions/board'
import type { PredictionRunner } from '@/lib/predictions/race'
import {
  createdOf,
  endOf,
  eventLiquidity,
  eventOpenInterest,
  eventVolume,
} from '@/lib/predictions/board'
import { track } from '@/lib/analytics-events'
import { predictionCategoryLabel } from '@/lib/predictions/category-display'
import { usePredictionSelect } from '@/lib/predictions/navigate'
import { binarySideOf } from '@/lib/predictions/event-labels'
import {
  byProbability,
  hasOneWinner,
  isRaceEvent,
  raceFieldKind,
  runnerPrice,
  runnersOf,
  topRunnerShare,
} from '@/lib/predictions/race'
import {
  formatPoints,
  formatProbability,
  nameFitsBar,
} from '@/lib/predictions/odds-lines'
import { formatCompactUsd } from '@/lib/format-price'
import { formatRelativeTime, formatTimeUntil } from '@/lib/format-time'

/** Answers a card draws before it defers to the full field. */
const LEADERS = 3

/** How much of the row a certain answer fills. The rest belongs to numbers. */
const FULL_BAR = 60

/** The shortest bar that still reads as one, in percent of the row. */
const SHORTEST_BAR = 2.2

export const EventCard = memo(function EventCard({
  answerWidth,
  onOpenField,
  row,
  sort,
  venueIcon,
}: {
  /** Width of an answer's row in pixels, the same for every card. */
  answerWidth: number
  onOpenField: (row: BoardEvent) => void
  row: BoardEvent
  sort: BoardSort
  /** The venue's mark, when the board mixes more than one. */
  venueIcon?: string
}) {
  const { t } = useTranslation()
  const select = usePredictionSelect()
  const [pointed, setPointed] = useState<number | null>(null)

  const race = isRaceEvent(row.event)
  const runners = useMemo(() => runnersOf(row.event), [row.event])
  const answers = useMemo(
    () =>
      race
        ? byProbability(runners).slice(0, LEADERS)
        : // Yes first, by name: a venue may list the two sides either way.
          runners.slice(0, 2).sort((a, b) => sideRank(a) - sideRank(b)),
    [race, runners],
  )
  const ahead = useMemo(() => {
    if (race) return 0
    let best = 0
    for (const [index, answer] of answers.entries()) {
      if ((runnerPrice(answer) ?? 0) > (runnerPrice(answers[best]) ?? 0)) {
        best = index
      }
    }
    return best
  }, [race, answers])
  const front = pointed ?? ahead

  // The two sides of a yes-or-no question mirror each other, so one line says
  // it all: Yes, the side the question is asked from.
  const charted = useMemo(
    () =>
      (race ? answers : answers.slice(0, 1)).map((answer) => ({
        pairKey: answer.yes.pairKey,
        price: runnerPrice(answer),
      })),
    [race, answers],
  )

  return (
    <article className="answers flex flex-col rounded-board bg-well px-4 pt-[15px] pb-3">
      <button
        className="group/question flex items-start gap-3 text-left outline-none"
        onClick={() =>
          select.openEvent({ venue: row.market, event: row.event })
        }
        type="button"
      >
        <span className="relative shrink-0">
          <EventThumbnail className="size-12" imageUrl={row.event.imageUrl} />
          {venueIcon && (
            <img
              alt=""
              className="absolute -right-1 -bottom-1 size-[18px] rounded-[5px] object-cover ring-2 ring-well"
              src={venueIcon}
              title={row.venueLabel}
            />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-3 font-display text-[20px] leading-[1.06] font-semibold tracking-[-0.035em] text-balance decoration-1 underline-offset-4 group-hover/question:underline group-focus-visible/question:underline">
            {row.event.title}
          </span>
          <span className="mt-[5px] block text-[12.5px] leading-snug text-muted-foreground">
            {factsOf(row, sort, t).join(', ')}
            {venueIcon && <span className="sr-only">, {row.venueLabel}</span>}
          </span>
        </span>
      </button>

      <OddsChart
        answers={charted}
        className="my-2.5 flex-1"
        front={race ? front : 0}
        market={row.market}
      />

      <div className="grid grid-cols-1 gap-1">
        {answers.map((answer, index) => (
          <Answer
            ahead={index === ahead}
            answer={answer}
            key={answer.yes.pairKey}
            onOpen={() =>
              select.select({
                venue: row.market,
                event: row.event,
                market: answer.market,
                pairKey: answer.yes.pairKey,
                label: answer.yes.label,
              })
            }
            onPoint={(on) => setPointed(on ? index : null)}
            width={answerWidth}
          />
        ))}
      </div>

      <CardFoot
        onOpenField={() => {
          track('prediction_full_field_opened', {
            runners_hidden: runners.length - answers.length,
          })
          onOpenField(row)
        }}
        race={race}
        row={row}
        runners={runners}
        shown={answers.length}
      />
    </article>
  )
})

function Answer({
  ahead,
  answer,
  onOpen,
  onPoint,
  width,
}: {
  ahead: boolean
  answer: PredictionRunner
  onOpen: () => void
  onPoint: (on: boolean) => void
  width: number
}) {
  const { t } = useTranslation()
  const price = runnerPrice(answer)
  const change = answer.yes.change24h
  const points = formatPoints(change)
  const bar = Math.max(SHORTEST_BAR, (price ?? 0) * FULL_BAR)
  const inside = nameFitsBar(answer.label, (width * bar) / 100)

  return (
    <button
      className="group/answer relative flex h-[34px] w-full items-center rounded-chip pl-3 text-left text-[14.5px] font-semibold transition-colors outline-none hover:bg-raised/60 focus-visible:ring-2 focus-visible:ring-ring"
      onBlur={() => onPoint(false)}
      onClick={onOpen}
      onFocus={() => onPoint(true)}
      onPointerEnter={() => onPoint(true)}
      onPointerLeave={() => onPoint(false)}
      title={answer.label}
      type="button"
    >
      <span
        aria-hidden
        className={cn(
          'fill-grow absolute inset-y-0 left-0 rounded-[9px]',
          ahead ? 'bg-field-cyan' : 'bg-(--answer-rest)',
        )}
        style={{ width: `${bar.toFixed(1)}%` }}
      />
      <span
        className={cn(
          'relative min-w-0 flex-1 truncate',
          ahead && inside && 'text-ink',
        )}
        style={
          inside
            ? undefined
            : { marginLeft: `max(0px, calc(${bar.toFixed(1)}% - 4px))` }
        }
      >
        {answer.label}
      </span>
      {points !== null && (
        <span
          className={cn(
            'relative ml-2 shrink-0 font-mono text-xs font-medium tabular-nums',
            points === '0.0'
              ? 'text-muted-foreground'
              : (change ?? 0) > 0
                ? 'text-up'
                : 'text-down',
          )}
          title={t('eventBoard.pointsToday', { points })}
        >
          {points}
        </span>
      )}
      <span className="relative w-[66px] shrink-0 text-right font-display text-[17px] tracking-[-0.03em] tabular-nums">
        {price === null ? '--' : formatProbability(price)}
      </span>
    </button>
  )
}

/** The rest of the field, or what the venue says about the book behind it. */
function CardFoot({
  onOpenField,
  race,
  row,
  runners,
  shown,
}: {
  onOpenField: () => void
  race: boolean
  row: BoardEvent
  runners: Array<PredictionRunner>
  shown: number
}) {
  const { t } = useTranslation()
  // A share of the field only means something when one answer takes it all.
  const share =
    race && hasOneWinner(row.event) ? topRunnerShare(runners, shown) : null
  // Liquidity is left off a race: it is stated per market on both venues, and
  // a sum across 128 books is a number nobody can act on.
  const liquidity = race ? null : eventLiquidity(row.event)
  const openInterest = eventOpenInterest(row.event)
  const left = [
    share !== null && runners.length > shown
      ? t('eventBoard.leadersHold', {
          count: shown,
          percent: Math.round(share * 100),
        })
      : null,
    liquidity === null
      ? null
      : t('eventBoard.liquidity', { value: formatCompactUsd(liquidity) }),
    // Contracts, not dollars: Kalshi's open interest is a position count, and
    // formatting it as money would invent a currency figure.
    openInterest === null
      ? null
      : t('eventBoard.openInterest', {
          value: Math.round(openInterest).toLocaleString('en-US'),
        }),
  ].filter(Boolean)
  const more = runners.length > shown
  if (left.length === 0 && !more) return null

  return (
    <div className="flex items-center justify-between gap-3 pt-2 text-[12.5px] text-muted-foreground">
      <span className="min-w-0 truncate tabular-nums">{left.join(', ')}</span>
      {more && (
        <button
          className="group/all -my-1 flex shrink-0 items-center gap-1 rounded-pick py-1 font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onOpenField}
          type="button"
        >
          {raceFieldKind(row.event) === 'candidates'
            ? t('eventBoard.allCandidates', { count: runners.length })
            : t('eventBoard.allOutcomes', { count: runners.length })}
          <ArrowRight className="size-3.5 transition-transform group-hover/all:translate-x-0.5" />
        </button>
      )}
    </div>
  )
}

type Translate = ReturnType<typeof useTranslation>['t']

/**
 * The line under the question.
 *
 * The listing time appears only under the New sort, and that is deliberate: it
 * is the fact the ordering is built on, so without it the board looks
 * shuffled, and on any other sort it is one more thing to read past.
 */
function factsOf(row: BoardEvent, sort: BoardSort, t: Translate) {
  const created = sort === 'new' ? createdOf(row.event) : null
  const volume = eventVolume(row.event)
  const end = endOf(row.event)
  return [
    created === null
      ? null
      : t('eventBoard.listed', { when: formatRelativeTime(created) }),
    row.event.category ? predictionCategoryLabel(t, row.event.category) : null,
    volume === null
      ? t('eventBoard.volumeUnknown')
      : t('eventBoard.volume', { value: formatCompactUsd(volume) }),
    end === null
      ? null
      : t('eventBoard.endsIn', { when: formatTimeUntil(end) }),
  ].filter((fact): fact is string => Boolean(fact))
}

/** Yes before No before anything the venue names for itself. */
function sideRank(runner: PredictionRunner): number {
  const side = binarySideOf(runner.label)
  return side === 'yes' ? 0 : side === 'no' ? 1 : 2
}
