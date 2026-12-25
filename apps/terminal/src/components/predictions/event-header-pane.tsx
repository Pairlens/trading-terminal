// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The question, above the chart. It is its own title: a row reading "Event
 * header" over a sentence in 28px was the one line nobody needed.
 *
 * A prediction contract's identity is a sentence, not a ticker, and the pair
 * route carries neither: it carries `KXBTCD-26AUG15-T53`. This pane is where
 * the sentence goes, along with the two facts that change what its price
 * MEANS — when it resolves, and what the venue says decides it.
 *
 * Two variants, chosen by the shape of the event rather than by the venue:
 *
 *   binary  one probability, big, with the day's move and the split between
 *           the two sides. 68¢ IS 68% — both readings are shown because a
 *           trader wants the price and a forecaster wants the probability.
 *   race    the price of the answer you are on, and under it the SUM of every
 *           Yes price. Over 100% is the vig; under 100% is a field the book
 *           has not finished quoting. Either way it is the number that decides
 *           whether sweeping the field is free money, and it is stated with
 *           the basis it was summed from.
 *
 * The live probability comes from the ticker stream already mounted for the
 * pair, in a leaf component, so the header's prose does not re-render on every
 * tick. Everything else comes from the events index.
 */
import { useTranslation } from 'react-i18next'
import { CircleHelp, FileText } from 'lucide-react'

import { cn } from '@pairlens/ui'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'
import { ScrollArea } from '@pairlens/ui/components/ui/scroll-area'

import { EventThumbnail } from './event-pieces'
import type { ReactNode } from 'react'
import type { PredictionEventContext } from '@/hooks/use-prediction-event'
import { PaneDesktopOnly } from '@/components/layout/pane-desktop-only'
import {
  PaneTitleSlot,
  usePaneGrab,
} from '@/components/layout/pane-header-slot'
import { predictionCategoryLabel } from '@/lib/predictions/category-display'
import { OutcomeSwitch } from '@/components/predictions/outcome-switch'
import { PaneEmpty, PaneErrorBanner } from '@/components/panes/pane-primitives'
import { usePanePair } from '@/lib/layout/pane-context'
import { liveQuotePrice } from '@/lib/live-price'
import { usePredictionEventContext } from '@/hooks/use-prediction-event'
import { useOptionalTickerData } from '@/lib/chart-terminal-context'
import { formatPoints } from '@/lib/predictions/odds-lines'
import { eventOverround, hasOneWinner } from '@/lib/predictions/race'
import { eventVolume } from '@/lib/predictions/board'
import { formatCompactUsd, formatPredictionPrice } from '@/lib/format-price'
import { normalizePairKey } from '@/lib/pairs'

export function EventHeaderPane() {
  const { t } = useTranslation()
  const pane = usePanePair()
  const context = usePredictionEventContext(
    pane?.pairKey ?? '',
    pane?.market ?? '',
  )

  if (!pane) {
    return (
      <PaneEmpty
        body={t('eventHeader.noPairBody')}
        icon={CircleHelp}
        title={t('eventHeader.noPairTitle')}
      />
    )
  }

  if (context.state === 'desktop-only') {
    return (
      <PaneDesktopOnly
        descriptionKey="events.desktopOnlyDescription"
        titleKey="events.desktopOnlyTitle"
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <Question context={context} />
      <Facts context={context} />

      {/* The field, right under the question. This is what makes the event the
          instrument rather than one of its answers: every side of the question
          is on screen and one click away from the ticket. */}
      <OutcomeSwitch layout="row" market={pane.market} pairKey={pane.pairKey} />

      {context.isRace ? (
        <RaceReading context={context} />
      ) : (
        <BinaryReading context={context} />
      )}

      {context.state === 'error' && context.error && (
        <PaneErrorBanner message={context.error} venue={context.venueLabel} />
      )}
    </div>
  )
}

function Question({ context }: { context: PredictionEventContext }) {
  const grab = usePaneGrab()
  return (
    <PaneTitleSlot className="@container/question">
      {/* In a narrow column the price goes under the question: side by side
          neither has room to be read. */}
      <div className="flex min-w-0 items-center gap-4 @max-[460px]/question:flex-col @max-[460px]/question:items-start @max-[460px]/question:gap-2.5">
        <div
          className="flex min-w-0 flex-1 cursor-grab items-center gap-3.5 select-none active:cursor-grabbing"
          {...grab}
        >
          <EventThumbnail
            className="size-12"
            imageUrl={context.event?.imageUrl}
          />
          <h2
            className="line-clamp-2 min-w-0 @max-[460px]/question:line-clamp-3 font-display text-[clamp(18px,4cqi,28px)] leading-[1.02] font-semibold tracking-[-0.045em] text-balance"
            title={context.title}
          >
            {context.title}
          </h2>
        </div>
        <Price context={context} />
      </div>
    </PaneTitleSlot>
  )
}

/**
 * What the answer you are on costs, live. A leaf of its own, so the prose
 * around it does not render on every tick.
 */
function Price({ context }: { context: PredictionEventContext }) {
  const { t } = useTranslation()
  const price = useAnswerPrice(context)
  const change = context.outcome?.change24h
  const points = formatPoints(change)
  if (price === null) return null

  return (
    <div className="shrink-0 text-right @max-[460px]/question:flex @max-[460px]/question:items-baseline @max-[460px]/question:gap-2.5">
      <p className="font-display text-[34px] leading-none font-semibold tracking-[-0.05em] tabular-nums">
        {formatPredictionPrice(price)}
      </p>
      <p className="mt-1 flex items-baseline justify-end gap-1.5 text-[12.5px] leading-none">
        <span className="max-w-[180px] truncate font-medium">
          {answerName(context)}
        </span>
        {points !== null && (
          <span
            className={cn(
              'font-mono text-xs tabular-nums',
              points === '0.0'
                ? 'text-muted-foreground'
                : (change ?? 0) > 0
                  ? 'text-up'
                  : 'text-down',
            )}
          >
            {t('eventHeader.changeToday', { value: points })}
          </span>
        )}
      </p>
    </div>
  )
}

function useAnswerPrice(context: PredictionEventContext): number | null {
  const ticker = useOptionalTickerData()
  // Null while the book is half-built; the index price is the fallback.
  return (
    liveQuotePrice(ticker) ??
    context.outcome?.price ??
    context.outcome?.ask ??
    null
  )
}

/** On a field the answer is the runner; which side of it is said by the side. */
function answerName(context: PredictionEventContext): string {
  const side = context.outcome?.label ?? context.entry?.outcome ?? ''
  if (!context.isRace) return side
  const key = normalizePairKey(context.outcome?.pairKey ?? '')
  const runner = context.runners.find(
    ({ yes, no }) =>
      normalizePairKey(yes.pairKey) === key ||
      (no !== null && normalizePairKey(no.pairKey) === key),
  )
  if (!runner) return side
  return normalizePairKey(runner.yes.pairKey) === key
    ? runner.label
    : `${runner.label}, ${side}`
}

/** One line, most useful first: what does not fit is left out whole. */
function Facts({ context }: { context: PredictionEventContext }) {
  const { t } = useTranslation()
  const volume = context.event ? eventVolume(context.event) : null
  const endMs =
    context.market?.endMs ?? context.event?.endMs ?? context.entry?.endMs
  const status = context.market?.status
  // One answer being decided is not the event being over: nineteen levels
  // Bitcoin already touched settle in March, and the rest trade until January.
  const partOnly =
    context.event?.markets.some((m) => (m.status ?? 'open') === 'open') ?? false

  return (
    <div className="flex h-6 flex-wrap items-center gap-x-4 gap-y-2 overflow-hidden text-[12.5px] whitespace-nowrap text-muted-foreground">
      {context.event?.category && (
        <span className="rounded-pick bg-asset-prediction px-2 py-0.5 text-[12px] font-semibold text-ink">
          {predictionCategoryLabel(t, context.event.category)}
        </span>
      )}
      {status && status !== 'open' && (
        <span className="font-semibold text-caution">
          {status === 'resolved'
            ? t(
                partOnly
                  ? 'eventHeader.outcomeResolved'
                  : 'eventHeader.statusResolved',
              )
            : t(
                partOnly
                  ? 'eventHeader.outcomeClosed'
                  : 'eventHeader.statusClosed',
              )}
        </span>
      )}
      {endMs !== undefined && (
        <Fact label={t('eventHeader.resolves')}>{formatResolution(endMs)}</Fact>
      )}
      <RulesChip context={context} />
      {volume !== null && (
        <Fact label={t('events.volumeLabel')}>{formatCompactUsd(volume)}</Fact>
      )}
      {context.isRace && (
        <span>
          <span className="font-mono text-foreground tabular-nums">
            {context.runners.length}
          </span>{' '}
          {t('eventHeader.tradeableOutcomes')}
        </span>
      )}
      <span>
        {t('eventHeader.venue')}{' '}
        <span className="font-medium text-foreground">
          {context.venueLabel}
        </span>
      </span>
    </div>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span>
      {label}{' '}
      <span className="font-mono text-foreground tabular-nums">{children}</span>
    </span>
  )
}

/**
 * The resolution instant, in the reader's own locale and time zone.
 *
 * Not a countdown: a countdown answers "how long do I have" and the meta row
 * already carries that reading everywhere else. A header answers "when is this
 * decided", and the answer to that is a date a user can put in a calendar.
 */
function formatResolution(endMs: number): string {
  const date = new Date(endMs)
  if (!Number.isFinite(date.getTime())) return '--'
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year:
      date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/**
 * The venue's own resolution criteria, behind a chip.
 *
 * Rendered only when the payload carries the text. Neither venue publishes a
 * rules URL, so there is nothing to link to, and a chip that opens an empty
 * popover is worse than no chip: it implies the terminal knows something it
 * does not.
 */
function RulesChip({ context }: { context: PredictionEventContext }) {
  const { t } = useTranslation()
  const rules = context.market?.rules?.trim()
  if (!rules) return null

  return (
    <Popover>
      <PopoverTrigger
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-pick leading-6 font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        type="button"
      >
        <FileText className="size-3.5 text-muted-foreground" />
        {t('eventHeader.rules')}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-96 p-0">
        <div className="px-4 pt-3.5 pb-1">
          <p className="font-display text-[17px] font-semibold tracking-[-0.03em]">
            {t('eventHeader.rulesTitle')}
          </p>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">
            {t('eventHeader.rulesSource', { venue: context.venueLabel })}
          </p>
        </div>
        <ScrollArea className="max-h-64">
          <p className="whitespace-pre-line px-4 pt-1.5 pb-4 text-[13px] leading-relaxed text-muted-foreground">
            {rules}
          </p>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}

/** Both sides of a yes-or-no question in one bar. */
function BinaryReading({ context }: { context: PredictionEventContext }) {
  const { t } = useTranslation()
  const price = useAnswerPrice(context)

  if (price === null) {
    return (
      <Reading>
        {context.state === 'loading'
          ? t('eventHeader.loadingPrice')
          : t('eventHeader.noPrice')}
      </Reading>
    )
  }

  const percent = Math.round(price * 100)

  return (
    <div>
      <Bar percent={percent} />
      <div className="mt-1.5 flex justify-between text-[12.5px] text-muted-foreground tabular-nums">
        <span>{t('eventHeader.sideYes', { percent })}</span>
        <span>
          {t('eventHeader.sideNo', {
            percent: 100 - percent,
            price: formatPredictionPrice(1 - price),
          })}
        </span>
      </div>
    </div>
  )
}

function RaceReading({ context }: { context: PredictionEventContext }) {
  const { t } = useTranslation()

  if (context.event && !hasOneWinner(context.event)) {
    // No sum and no advice: every answer that comes true pays, so the prices
    // do not belong to one dollar and buying or selling them all is no trade.
    const closed = context.runners.filter((r) => r.settled).length
    return (
      <Reading>
        {t('eventHeader.severalCanWin')}
        {closed > 0 && (
          <>
            {' '}
            {t('eventHeader.openAndClosed', {
              open: context.runners.length - closed,
              closed,
            })}
          </>
        )}
      </Reading>
    )
  }

  const overround = eventOverround(context.runners)

  if (!overround) {
    return (
      <Reading>
        {context.state === 'loading'
          ? t('eventHeader.loadingPrice')
          : t('eventHeader.noOverround')}
      </Reading>
    )
  }

  const edgePercent = Math.abs(overround.edge * 100).toFixed(1)
  const over = overround.edge > 0
  // Which prices were summed is half of what the number means: asks are what
  // a sweep would pay, last prints are only a picture of the field.
  const basis = [
    overround.basis === 'ask'
      ? t('eventHeader.basisAsk', { count: overround.counted })
      : t('eventHeader.basisLast', { count: overround.counted }),
    overround.missing > 0
      ? t('eventHeader.basisMissing', { count: overround.missing })
      : null,
  ].filter(Boolean)
  const reading = [
    over
      ? t('eventHeader.overroundOver', { percent: edgePercent })
      : t('eventHeader.overroundUnder', { percent: edgePercent }),
    // What buying costs is only known from asks. Buying is also all that is
    // said: selling the field happens at the bids, which this does not sum,
    // and a race can end with a name that is not on the list yet.
    overround.basis === 'ask'
      ? t(over ? 'eventHeader.buyAllLoses' : 'eventHeader.buyAllMayPay')
      : null,
    basis.join(', '),
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="shrink-0 text-[12.5px] text-muted-foreground">
          {t('eventHeader.overroundLabel')}
        </span>
        {/* A fair field is full; what is over it spills past in the caution
            colour. */}
        <Bar
          className="flex-1"
          percent={Math.min(100, overround.total * 100)}
          spill={over ? (1 - 1 / overround.total) * 100 : 0}
        />
        <span className="font-display text-[21px] leading-none font-semibold tracking-[-0.035em] tabular-nums">
          {(overround.total * 100).toFixed(1)}%
        </span>
      </div>
      <p
        className="mt-1.5 line-clamp-2 text-[12.5px] text-muted-foreground"
        title={reading}
      >
        {reading}
      </p>
    </div>
  )
}

function Reading({ children }: { children: ReactNode }) {
  return <p className="text-[12.5px] text-muted-foreground">{children}</p>
}

function Bar({
  className,
  percent,
  spill = 0,
}: {
  className?: string
  percent: number
  spill?: number
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative block h-2 overflow-hidden rounded-full bg-raised',
        className,
      )}
    >
      <span
        className="fill-grow absolute inset-y-0 left-0 rounded-full bg-asset-prediction"
        style={{ width: `${percent.toFixed(1)}%` }}
      />
      {spill > 0 && (
        <span
          className="absolute inset-y-0 right-0 bg-caution"
          style={{ width: `${spill.toFixed(1)}%` }}
        />
      )}
    </span>
  )
}
