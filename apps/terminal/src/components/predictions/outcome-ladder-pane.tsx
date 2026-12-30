// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every answer in the field, priced, sortable, searchable, tradeable from the
 * row.
 *
 * This is the fix for "show 124 more". A race event is one question with a
 * hundred answers, and until now the only way to reach the ninetieth was to
 * page through an event dialog that showed four at a time. Here the whole
 * field is one table: filter it, sort it, and stake from the row you land on.
 *
 * Three rules the pane is built around.
 *
 * The ladder is the event's TRADING surface. A Yes or No chip points the book,
 * the tape and the ticket at that answer, without leaving the event: the pair
 * is the question, and picking a side of it is a selection rather than a trip
 * to another instrument. That is why the chips are the biggest targets in the
 * row. The basket button beside them is deliberately smaller and separate:
 * adding to a basket must never be something a user does by accident while
 * trying to look at a runner.
 *
 * The whole ROW takes Yes. Anywhere that is not one of those three controls —
 * the rank, the sparkline, the volume, the empty space between them — is the
 * same target as the runner's name, because a row in a ladder reads as one
 * object and a 12px name is a small thing to have to hit. The three controls
 * stop the event so they keep their own meanings, and so `select` (which
 * tracks) fires exactly once per click.
 *
 * Sorting never happens on a tick. The prices come from the events index on a
 * 60-second stale timer, so rows hold still while you read them; the live
 * price lives on the chart, one click away.
 *
 * The tail is stated, never hidden. A field of 128 has a hundred runners under
 * 4¢ and rendering all of them costs a REST call per sparkline, so the pane
 * renders a page at a time and the footer says exactly what is not on screen
 * and what it is worth.
 */
import { Fragment, memo, useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListOrdered, Plus, Search } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Input } from '@pairlens/ui/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'

import type { PredictionEventContext } from '@/hooks/use-prediction-event'
import type { PredictionRunner } from '@/lib/predictions/race'
import { MiniPriceChart } from '@/components/discovery/mini-price-chart'
import { PaneDesktopOnly } from '@/components/layout/pane-desktop-only'
import {
  PANE_FOOTNOTE,
  PaneEmpty,
  PaneErrorBanner,
  Th,
} from '@/components/panes/pane-primitives'
import { usePanePair } from '@/lib/layout/pane-context'
import { usePredictionEventContext } from '@/hooks/use-prediction-event'
import { LAST_MONTH_WINDOW, MONTH_WINDOW } from '@/hooks/use-sparkline'
import { basketEventKey, stageBasketLeg } from '@/lib/predictions/basket-store'
import { usePredictionSelect } from '@/lib/predictions/navigate'
import { runnerColorIndex, runnerToken } from '@/lib/predictions/palette'
import { runnerPrice } from '@/lib/predictions/race'
import { formatCompactUsd, formatPredictionPrice } from '@/lib/format-price'
import { normalizePairKey } from '@/lib/pairs'

/** Rows rendered before the footer takes over. Each carries a sparkline. */
const PAGE_SIZE = 40

/** Below this the runners are the tail, and the footer sums them instead. */
const TAIL_PRICE = 0.04

type LadderSort = 'probability' | 'change' | 'volume' | 'name'

const SORT_LABEL_KEYS: Record<LadderSort, string> = {
  probability: 'outcomeLadder.sort.probability',
  change: 'outcomeLadder.sort.change',
  volume: 'outcomeLadder.sort.volume',
  name: 'outcomeLadder.sort.name',
}

export function OutcomeLadderPane() {
  const { t } = useTranslation()
  const pane = usePanePair()
  const context = usePredictionEventContext(
    pane?.pairKey ?? '',
    pane?.market ?? '',
  )

  if (!pane) {
    return (
      <PaneEmpty
        body={t('outcomeLadder.noPairBody')}
        icon={ListOrdered}
        title={t('outcomeLadder.noPairTitle')}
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

  if (context.state === 'loading') {
    return (
      <PaneEmpty
        body={t('outcomeLadder.loadingBody')}
        icon={ListOrdered}
        title={t('outcomeLadder.loadingTitle')}
      />
    )
  }

  if (context.runners.length === 0) {
    return (
      <div className="flex h-full flex-col">
        {context.state === 'error' && context.error && (
          <div className="py-2">
            <PaneErrorBanner
              message={context.error}
              venue={context.venueLabel}
            />
          </div>
        )}
        <div className="min-h-0 flex-1">
          <PaneEmpty
            body={
              context.state === 'not-found'
                ? t('outcomeLadder.notFoundBody')
                : t('outcomeLadder.emptyBody')
            }
            icon={ListOrdered}
            title={
              context.state === 'not-found'
                ? t('outcomeLadder.notFoundTitle')
                : t('outcomeLadder.emptyTitle')
            }
          />
        </div>
      </div>
    )
  }

  return <Ladder activePairKey={pane.pairKey} context={context} />
}

function Ladder({
  context,
  activePairKey,
}: {
  context: PredictionEventContext
  activePairKey: string
}) {
  const { t } = useTranslation()
  const select = usePredictionSelect()
  const [sort, setSort] = useState<LadderSort>('probability')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE_SIZE)
  const deferredQuery = useDeferredValue(query)

  const { runners, event } = context
  const active = normalizePairKey(activePairKey)

  const filtered = useMemo(() => {
    const needle = deferredQuery.trim().toLowerCase()
    if (!needle) return runners
    return runners.filter(
      (runner) =>
        runner.label.toLowerCase().includes(needle) ||
        runner.market.title.toLowerCase().includes(needle),
    )
  }, [runners, deferredQuery])

  const sorted = useMemo(() => sortRunners(filtered, sort), [filtered, sort])

  /** Where the ones nobody trades any more start, or -1. */
  const firstDecided = sorted.findIndex((runner) => runner.settled)

  const visible = sorted.slice(0, shown)
  const hidden = sorted.slice(shown)
  const hiddenVolume = hidden.reduce(
    (sum, runner) => sum + (runner.market.volume ?? 0),
    0,
  )
  // Only claim "below 4¢" when the hidden rows really are the cheap tail; on
  // any other sort the hidden rows are simply the ones further down.
  const hiddenIsTail =
    sort === 'probability' &&
    hidden.length > 0 &&
    hidden.every((runner) => (runnerPrice(runner) ?? 0) < TAIL_PRICE)

  const eventKey = event ? basketEventKey(context.venue, event.id) : null
  const sorts = (Object.keys(SORT_LABEL_KEYS) as Array<LadderSort>).map(
    (value) => ({ value, label: t(SORT_LABEL_KEYS[value]) }),
  )

  return (
    <div className="flex h-full flex-col">
      {/* Controls only: the shell header already names the pane. */}
      <div className="flex shrink-0 items-center gap-2 pb-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            onChange={(e) => {
              setQuery(e.target.value)
              setShown(PAGE_SIZE)
            }}
            placeholder={t('outcomeLadder.filterPlaceholder', {
              count: runners.length,
            })}
            value={query}
          />
        </div>
        <Select
          items={sorts}
          onValueChange={(value) => setSort(value as LadderSort)}
          value={sort}
        >
          <SelectTrigger className="shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sorts.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <table className="w-full table-fixed">
          {/* Paints the column's own card surface, not the page's: a
              sticky bg-background thead reads as a hole once the pane sits
              on a --card column. */}
          <thead className="sticky top-0 z-10 bg-card">
            <tr>
              <Th className="w-7 pl-1">{t('outcomeLadder.columns.rank')}</Th>
              <Th>{t('outcomeLadder.columns.outcome')}</Th>
              {/* The Yes chip carries the same number, so in a narrow column
                  this one gives its width to the names. */}
              <Th
                align="right"
                className="hidden w-[68px] @min-[480px]/pane:table-cell"
              >
                {t('outcomeLadder.columns.yes')}
              </Th>
              <Th
                align="right"
                className="hidden w-[60px] @min-[480px]/pane:table-cell"
              >
                {t('outcomeLadder.columns.change')}
              </Th>
              <Th className="hidden w-[92px] pl-1 @min-[620px]/pane:table-cell">
                {t('outcomeLadder.columns.trend')}
              </Th>
              <Th
                align="right"
                className="hidden w-[72px] @min-[560px]/pane:table-cell"
              >
                {t('outcomeLadder.columns.volume')}
              </Th>
              {/* Wide enough that a chip never wraps, in any locale. Worst
                  case is a 5-letter word ("Tidak", "Không") plus the longest
                  price a 0..1 contract can print, "99.9¢". The two are
                  `flex-1` and split the column evenly, so the Yes chips line
                  up down the pane instead of going ragged. Narrow, the words
                  go up here and the chips keep the price. */}
              <Th
                align="right"
                className="w-[164px] pr-0 @min-[480px]/pane:w-[236px]"
              >
                <span className="hidden @min-[480px]/pane:inline">
                  {t('outcomeLadder.columns.trade')}
                </span>
                <span className="flex gap-1.5 pr-1 text-center @min-[480px]/pane:hidden">
                  <span className="flex-1">
                    {t('outcomeLadder.columns.yes')}
                  </span>
                  <span className="flex-1">
                    {t('outcomeLadder.columns.no')}
                  </span>
                  <span className="w-7" />
                </span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {visible.map((runner, index) => (
              <Fragment key={runner.yes.pairKey}>
                {sort === 'probability' && index === firstDecided && (
                  <tr>
                    <td
                      className="pt-3 pb-1 pl-1.5 text-[13px] font-semibold"
                      colSpan={7}
                    >
                      {t('outcomeLadder.decided')}
                    </td>
                  </tr>
                )}
                <LadderRow
                  active={
                    normalizePairKey(runner.yes.pairKey) === active ||
                    (runner.no !== null &&
                      normalizePairKey(runner.no.pairKey) === active)
                  }
                  colorIndex={runnerColorIndex(runners, runner.yes.pairKey)}
                  context={context}
                  eventKey={eventKey}
                  onOpen={select.select}
                  onStage={select.pin}
                  rank={index + 1}
                  runner={runner}
                />
              </Fragment>
            ))}
          </tbody>
        </table>

        {visible.length === 0 && (
          <p className="py-6 text-center text-[13px] text-muted-foreground">
            {t('outcomeLadder.noMatches')}
          </p>
        )}
      </div>

      {hidden.length > 0 && (
        <div className="flex shrink-0 items-center gap-3 pt-1.5">
          <span className={cn('min-w-0 flex-1 truncate', PANE_FOOTNOTE)}>
            {hiddenIsTail
              ? t('outcomeLadder.tailBelow', {
                  count: hidden.length,
                  price: formatPredictionPrice(TAIL_PRICE),
                  volume: formatCompactUsd(hiddenVolume),
                })
              : t('outcomeLadder.tailMore', {
                  count: hidden.length,
                  volume: formatCompactUsd(hiddenVolume),
                })}
          </span>
          <button
            className="shrink-0 cursor-pointer text-[13px] font-medium underline-offset-4 hover:underline"
            onClick={() => setShown((n) => n + PAGE_SIZE)}
            type="button"
          >
            {t('outcomeLadder.showMore', {
              count: Math.min(PAGE_SIZE, hidden.length),
            })}
          </button>
        </div>
      )}
    </div>
  )
}

function sortRunners(
  runners: Array<PredictionRunner>,
  sort: LadderSort,
): Array<PredictionRunner> {
  const scored = runners.map((runner, index) => ({ runner, index }))

  const rank = (entry: { runner: PredictionRunner }): number | null => {
    switch (sort) {
      case 'probability':
        return runnerPrice(entry.runner)
      case 'change': {
        const change = entry.runner.yes.change24h
        return typeof change === 'number' ? Math.abs(change) : null
      }
      case 'volume': {
        const volume = entry.runner.market.volume
        return typeof volume === 'number' ? volume : null
      }
      case 'name':
        return null
    }
  }

  if (sort === 'name') {
    return scored
      .sort(
        (a, b) =>
          a.runner.label.localeCompare(b.runner.label) || a.index - b.index,
      )
      .map((entry) => entry.runner)
  }

  // Unrankable rows sink rather than sorting as zero: a runner with no
  // published volume is not the least-traded runner.
  return scored
    .sort((a, b) => {
      if (sort === 'probability' && a.runner.settled !== b.runner.settled)
        return a.runner.settled ? 1 : -1
      const left = rank(a)
      const right = rank(b)
      if (left === null && right === null) return a.index - b.index
      if (left === null) return 1
      if (right === null) return -1
      return right - left || a.index - b.index
    })
    .map((entry) => entry.runner)
}

/** "Yes 62¢", or in a narrow column the price alone: the header has the word. */
function SidePrice({
  price,
  sentence,
}: {
  price: number | null
  sentence: 'outcomeLadder.yesChip' | 'outcomeLadder.noChip'
}) {
  const { t } = useTranslation()
  const shown = price === null ? '--' : formatPredictionPrice(price)
  return (
    <>
      <span aria-hidden className="@min-[480px]/pane:hidden">
        {shown}
      </span>
      <span className="sr-only @min-[480px]/pane:not-sr-only">
        {t(sentence, { price: shown })}
      </span>
    </>
  )
}

const SIDE_CHIP =
  'h-7 flex-1 cursor-pointer rounded-pick px-2 font-mono text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-40'

const LadderRow = memo(function LadderRow({
  runner,
  rank,
  active,
  colorIndex,
  context,
  eventKey,
  onOpen,
  onStage,
}: {
  runner: PredictionRunner
  rank: number
  active: boolean
  colorIndex: number
  context: PredictionEventContext
  eventKey: string | null
  onOpen: ReturnType<typeof usePredictionSelect>['select']
  onStage: ReturnType<typeof usePredictionSelect>['pin']
}) {
  const { t } = useTranslation()
  const price = runnerPrice(runner)
  const change = runner.yes.change24h
  const volume = runner.market.volume
  const noPrice = runner.no
    ? (runner.no.price ?? runner.no.ask ?? (price === null ? null : 1 - price))
    : price === null
      ? null
      : 1 - price

  const selection = (pairKey: string, label: string) => ({
    venue: context.venue,
    event: context.event!,
    market: runner.market,
    pairKey,
    label,
    surface: 'ladder' as const,
  })

  const canSelect = context.event !== null

  const takeYes = () => {
    if (!canSelect) return
    onOpen(selection(runner.yes.pairKey, runner.yes.label))
  }

  return (
    <tr
      className={cn(
        'h-10 transition-colors [&>td:first-child]:rounded-l-chip [&>td:last-child]:rounded-r-chip',
        canSelect && 'cursor-pointer',
        active ? 'bg-well' : 'hover:bg-well',
      )}
      onClick={takeYes}
    >
      <td className="pl-1.5 font-mono text-xs text-muted-foreground tabular-nums">
        {rank}
      </td>
      <td className="min-w-0 pr-3">
        {/* Still a real button, and still the only one in the row a keyboard
            reaches: the row's own click is a pointer shortcut, not the
            control. */}
        <button
          className="flex max-w-full min-w-0 cursor-pointer items-center gap-2 rounded-pick text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          disabled={!canSelect}
          onClick={(e) => {
            e.stopPropagation()
            takeYes()
          }}
          title={runner.market.title}
          type="button"
        >
          <span
            className="size-2.5 shrink-0 rounded-[3px]"
            style={{ background: runnerToken(colorIndex) }}
          />
          <span
            className={cn(
              'truncate text-sm',
              active ? 'font-semibold' : 'font-medium',
            )}
          >
            {runner.label}
          </span>
        </button>
      </td>
      <td className="hidden pr-3 text-right font-display text-[17px] font-semibold tracking-[-0.03em] tabular-nums @min-[480px]/pane:table-cell">
        {price === null ? '--' : formatPredictionPrice(price)}
      </td>
      <td
        className={cn(
          'hidden pr-3 text-right font-mono text-xs tabular-nums @min-[480px]/pane:table-cell',
          change === undefined || change === 0
            ? 'text-muted-foreground'
            : change > 0
              ? 'text-up'
              : 'text-down',
        )}
      >
        {change === undefined
          ? '--'
          : `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatPredictionPrice(Math.abs(change))}`}
      </td>
      <td className="hidden pr-3 pl-1 @min-[620px]/pane:table-cell">
        <MiniPriceChart
          className="h-5 w-full"
          historyWindow={
            (runner.market.status ?? 'open') === 'open'
              ? MONTH_WINDOW
              : LAST_MONTH_WINDOW
          }
          market={context.venue}
          pair={runner.yes.pairKey}
        />
      </td>
      <td className="hidden pr-3 text-right font-mono text-xs text-muted-foreground tabular-nums @min-[560px]/pane:table-cell">
        {typeof volume === 'number' ? formatCompactUsd(volume) : '--'}
      </td>
      <td className="pr-1">
        <div className="flex items-center justify-end gap-1.5">
          <button
            className={cn(
              SIDE_CHIP,
              runner.settled
                ? 'bg-well text-muted-foreground hover:text-foreground'
                : 'bg-up-wash text-up-text hover:bg-up/30',
            )}
            disabled={!canSelect || price === null}
            onClick={(e) => {
              e.stopPropagation()
              takeYes()
            }}
            type="button"
          >
            <SidePrice price={price} sentence="outcomeLadder.yesChip" />
          </button>
          <button
            className={cn(
              SIDE_CHIP,
              runner.settled
                ? 'bg-well text-muted-foreground hover:text-foreground'
                : 'bg-down-wash text-down-text hover:bg-down/30',
            )}
            disabled={!canSelect || !runner.no || noPrice === null}
            onClick={(e) => {
              e.stopPropagation()
              if (!canSelect || !runner.no) return
              onOpen(selection(runner.no.pairKey, runner.no.label))
            }}
            type="button"
          >
            <SidePrice price={noPrice} sentence="outcomeLadder.noChip" />
          </button>
          {/* Smaller and separate from the chips on purpose: staking must not
              be a thing a user does while reaching for a runner. */}
          <button
            aria-label={t('outcomeLadder.addToBasket', { name: runner.label })}
            className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-pick text-muted-foreground transition-colors hover:bg-raised hover:text-foreground disabled:opacity-40"
            disabled={
              !canSelect || !eventKey || price === null || runner.settled
            }
            onClick={(e) => {
              e.stopPropagation()
              if (!canSelect || !eventKey) return
              onStage(selection(runner.yes.pairKey, runner.yes.label))
              stageBasketLeg(eventKey, {
                pairKey: runner.yes.pairKey,
                market: context.venue,
                label: runner.label,
                stake: '',
              })
            }}
            title={t('outcomeLadder.addToBasket', { name: runner.label })}
            type="button"
          >
            <Plus className="size-4" />
          </button>
        </div>
      </td>
    </tr>
  )
})
