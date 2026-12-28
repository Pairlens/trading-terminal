// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Odds that moved: when they changed their mind, and what is to be got. */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'

import type { OddsMoverRow } from '@/lib/predictions/movers'
import type { PredictionRunner } from '@/lib/predictions/race'
import {
  Facts,
  Foot,
  Head,
  Moves,
  PriceLine,
  Verdict,
  Well,
} from '@/components/movers-preview/kit'
import { EventThumbnail } from '@/components/predictions/event-pieces'
import { HOUR_MS, useOddsWeek, useRested } from '@/hooks/use-mover-preview'
import { useTick } from '@/hooks/use-tick'
import { formatCompactUsd, formatPredictionPrice } from '@/lib/format-price'
import { clockTime, shortMoment } from '@/lib/format-time'
import {
  isWideGap,
  oddsDay,
  paysBack,
  pointsText,
  readOdds,
} from '@/lib/movers-preview/odds'
import { binarySideOf } from '@/lib/predictions/event-labels'
import { byProbability, runnersOf } from '@/lib/predictions/race'

/** Answers there is room for. */
const SHOWN = 4

export function OddsCard({ row }: { row: OddsMoverRow }) {
  const { t, i18n } = useTranslation()
  const now = useTick()
  const { event, marketSummary: market, outcome, price } = row
  const candles = useOddsWeek(row.market, outcome.pairKey, useRested(row.key))
  // To the minute: the line does not have to be drawn again every second.
  const minute = Math.floor(now / 60_000)
  const day = useMemo(
    () => candles && oddsDay(candles, price, minute * 60_000),
    [candles, minute, price],
  )

  const points = price * 100
  const move = row.change * 100
  const gap =
    outcome.ask !== undefined && outcome.bid !== undefined
      ? Math.round((outcome.ask - outcome.bid) * 100)
      : null
  const reading = readOdds({
    biggest: day?.biggest ?? null,
    gap,
    move,
    now,
    startsAt: market.startsMs,
  })
  const live = reading.kind === 'live'
  // What a walk or a jump is read from.
  const dated = live || reading.kind === 'gap'
  const pointsMoved = (by: number) => {
    const size = Math.abs(Math.round(by))
    return t('movers.preview.odds.points', {
      count: size,
      points: by > 0 ? `+${size}` : by < 0 ? `-${size}` : '0',
    })
  }

  const [title, detail] =
    !day && !dated
      ? day === undefined
        ? [
            t('movers.preview.wait'),
            t('movers.preview.odds.asking', { venue: row.venueLabel }),
          ]
        : [
            t('movers.preview.unknown'),
            t('movers.preview.odds.noHistory', { venue: row.venueLabel }),
          ]
      : live
        ? [
            t('movers.preview.odds.live'),
            t('movers.preview.odds.liveBody', {
              time: clockTime(market.startsMs!, i18n.language),
            }),
          ]
        : reading.kind === 'gap'
          ? [
              t('movers.preview.odds.gap'),
              t('movers.preview.odds.gapBody', { count: gap! }),
            ]
          : reading.kind === 'jump'
            ? [
                t(
                  day!.biggest!.points > 0
                    ? 'movers.preview.odds.jumped'
                    : 'movers.preview.odds.fell',
                  { time: clockTime(day!.biggest!.at, i18n.language) },
                ),
                t('movers.preview.odds.withinAnHour', {
                  count: Math.abs(Math.round(day!.biggest!.points)),
                }),
              ]
            : [
                t(
                  move > 0
                    ? 'movers.preview.odds.climbed'
                    : 'movers.preview.odds.slid',
                ),
                t('movers.preview.odds.noSingleHour'),
              ]

  const answers = useMemo(() => answersOf(row), [row])
  const ends = market.endMs ?? event.endMs
  // "Yes" is what the question asks. Anything else has to be said.
  const side = binarySideOf(outcome.label) ? null : outcome.label

  return (
    <>
      <Head
        aside={t('movers.preview.odds.from', {
          percent: `${pointsText(row.previous * 100)}%`,
        })}
        name={row.title}
        picture={
          <EventThumbnail
            className="size-16 rounded-[16px]"
            imageUrl={event.imageUrl ?? market.imageUrl}
          />
        }
        question
        sub={[row.qualifier, side].filter(Boolean).join(', ')}
        value={`${pointsText(points)}%`}
      />
      <PriceLine
        base={row.previous * 100}
        high={100}
        label={t('movers.preview.odds.line')}
        low={0}
        mark={markOf()}
        none={t('movers.preview.noChart')}
        step
        values={day && day.hours}
      />
      <Moves
        moves={[
          { label: '24h', text: pointsMoved(move), value: move },
          ...(day && day.weekAgo !== null
            ? [
                {
                  label: '7d',
                  text: pointsMoved(points - day.weekAgo),
                  value: points - day.weekAgo,
                },
              ]
            : []),
        ]}
        note={t('movers.preview.odds.scale')}
      />
      <Verdict
        detail={detail}
        title={title}
        tone={
          !day && !dated ? (day === null ? 'unknown' : 'none') : reading.tone
        }
      >
        {answers.length > 1 && <Answers answers={answers} row={row} />}
      </Verdict>
      <Well title={t('movers.preview.odds.right')}>
        <Payouts row={row} />
        <Facts
          facts={[
            ends !== undefined && {
              label: t('movers.preview.odds.ends'),
              value: live
                ? t('movers.preview.odds.withTheGame')
                : shortMoment(ends, i18n.language),
            },
            gap !== null && {
              label: t('movers.preview.odds.between'),
              look: isWideGap(gap),
              value: t('movers.preview.odds.cents', { count: gap }),
            },
            market.volume24h !== undefined && {
              label: t('movers.preview.tradedDay'),
              value: formatCompactUsd(market.volume24h),
            },
          ]}
        />
      </Well>
      <Foot market={row.market} name={row.venueLabel} />
    </>
  )

  /** The kick-off, or the hour that moved it. */
  function markOf() {
    if (!day || day.hours.length < 2) return undefined
    if (live) {
      const at = day.hours.length - 1 - (now - market.startsMs!) / HOUR_MS
      return at > 0 ? { at, text: t('movers.preview.odds.start') } : undefined
    }
    return reading.kind === 'jump'
      ? {
          at: day.biggest!.index,
          text: clockTime(day.biggest!.at, i18n.language),
        }
      : undefined
  }
}

/** The other answers, because one that rises takes it from somebody. */
function answersOf({ event, outcome }: OddsMoverRow): Array<PredictionRunner> {
  const runners = runnersOf(event).filter((runner) => !runner.settled)
  const ranked = byProbability(runners)
  const first = ranked.slice(0, SHOWN)
  const mine = ranked.find((runner) => runner.yes.pairKey === outcome.pairKey)
  // It moved, so it is on its own card however small it is.
  return !mine || first.includes(mine) ? first : [...first.slice(0, -1), mine]
}

function Answers({
  answers,
  row,
}: {
  answers: ReadonlyArray<PredictionRunner>
  row: OddsMoverRow
}) {
  return (
    <ul className="grid grid-cols-1 gap-[3px]">
      {answers.map(({ label, yes }) => {
        const mine = yes.pairKey === row.outcome.pairKey
        const price = mine ? row.price : (yes.price ?? yes.ask ?? 0)
        return (
          <li
            className={cn(
              'relative flex h-[25px] items-center justify-between gap-2 overflow-hidden rounded-[7px] bg-raised px-2',
              mine ? 'font-semibold' : 'text-quiet',
            )}
            key={yes.pairKey}
          >
            <i
              aria-hidden
              className={cn(
                'peek-slide absolute inset-y-0 left-0 rounded-[7px]',
                mine ? 'bg-asset-prediction/45' : 'bg-key',
              )}
              style={{ width: `${Math.max(2, price * 100)}%` }}
            />
            <span className="relative truncate">{label}</span>
            <b className="relative font-mono text-[0.96em] font-medium tabular-nums">
              {pointsText(price * 100)}%
            </b>
          </li>
        )
      })}
    </ul>
  )
}

/** What a side costs now, and what a hundred dollars on it comes back as. */
function Payouts({ row }: { row: OddsMoverRow }) {
  const { t } = useTranslation()
  const { marketSummary, outcome, price } = row
  const against =
    marketSummary.outcomes.length === 2
      ? marketSummary.outcomes.find((other) => other !== outcome)
      : undefined
  const sides = [
    { label: outcome.label, price: outcome.ask ?? price },
    ...(against
      ? [
          {
            label: against.label,
            price: against.ask ?? 1 - (outcome.bid ?? price),
          },
        ]
      : []),
  ].filter((side) => side.price > 0 && side.price < 1)
  return (
    <ul className="grid auto-cols-fr grid-flow-col gap-1.5">
      {sides.map((side) => (
        <li
          className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-1.5 gap-y-[3px] rounded-[9px] bg-raised px-2.5 pt-2 pb-[9px]"
          key={side.label}
        >
          <span className="truncate">{side.label}</span>
          <b className="font-display text-[1.36em] leading-none font-semibold tracking-[-0.04em]">
            {formatPredictionPrice(side.price)}
          </b>
          <span className="col-span-2 truncate text-[0.92em] text-quiet">
            {t('movers.preview.odds.paysBack', {
              amount: `$${paysBack(side.price).toLocaleString('en-US')}`,
            })}
          </span>
        </li>
      ))}
    </ul>
  )
}
