// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Funding Belt — the carry clock for the contract on screen.
 *
 * A cell of the layout rather than chart chrome, which is the point: a trader
 * who does not care about carry removes the pane and the chart takes the height
 * back. Under a chart it is one row, 96px tall. In a column it wraps, and where
 * there is height left over every payment of the last week gets a bar.
 *
 * What it costs to hold is stated two ways, and never both at once. With a
 * position open it prices THAT size, which is the number that matters. With no
 * position it prices a stated 1,000 of the settle currency, labelled as such —
 * a cost figure with no size behind it would otherwise read as a real charge
 * against an account that has nothing in the contract.
 *
 * No stream subscriptions. Funding moves once per settlement and the belt reads
 * the same cached snapshot the scanners do; the countdown is the only thing
 * that ticks, and it is its own component so the rest of the belt does not
 * re-render every second.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { usePanePair } from '@pairlens/plugin-sdk'

import { cn } from '@pairlens/ui/lib/utils'

import {
  FundingCountdown,
  VenuesSilent,
  ratePercent,
  signedPercent,
} from './funding-scanner'
import type { FundingCell } from '@/lib/futures/funding-rows'
import type { FundingPoint } from '@/lib/futures/funding-math'
import { useRoom } from '@/hooks/use-room'
import { PaneNotice } from '@/components/panes/pane-notice'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'
import {
  annualizedFunding,
  fundingCost,
  fundingOverWindow,
} from '@/lib/futures/funding-math'
import { buildFundingRows } from '@/lib/futures/funding-rows'
import {
  useFundingHistory,
  useFundingRates,
  useFuturesFundingVenues,
} from '@/hooks/use-funding-rates'
import {
  useFuturesAccounts,
  useFuturesPositions,
} from '@/hooks/use-futures-positions'

/** Notional the cost figures assume when nothing is open. Stated in the copy. */
const REFERENCE_NOTIONAL = 1_000

const HOUR_MS = 3_600_000

const BELT_FIGURE =
  'font-display text-[26px] leading-none font-semibold tracking-[-0.04em] tabular-nums pb-1'

export function FundingBeltPane() {
  const { t } = useTranslation()
  const activePair = usePanePair()
  const venues = useFuturesFundingVenues()

  const pairKey = activePair?.pairKey ?? ''
  const market = activePair?.market ?? ''
  const base = pairKey.split('-')[0] ?? ''
  // Three segments is what makes a pair key a perp: BASE-QUOTE-SETTLE. A spot
  // pair on a spot venue has no funding to show, and saying so beats an empty
  // row of dashes.
  const isPerp = pairKey.split('-').filter(Boolean).length === 3
  const venue = venues.find((v) => v.market === market) ?? null

  const { data: results } = useFundingRates(venues, {
    bases: base ? [base] : [],
  })
  const { data: history } = useFundingHistory(venue, isPerp ? pairKey : '')

  const cells = useMemo(() => {
    const rows = buildFundingRows(results, () => 0)
    const row = rows.find((r) => r.base === base)
    return row ? Object.values(row.cells) : []
  }, [results, base])

  const own = cells.find((c) => c.market === market) ?? null

  const [ref, roomy] = useRoom({ height: 260 })

  const accounts = useFuturesAccounts()
  const { data: positions } = useFuturesPositions(accounts)
  const position = useMemo(() => {
    for (const result of positions) {
      if (result.account.market !== market) continue
      const hit = result.positions.find((p) => p.pair === pairKey)
      if (hit) return hit
    }
    return null
  }, [positions, market, pairKey])

  if (!activePair || !isPerp || !venue) {
    return (
      <PaneNotice
        body={t('fundingBelt.emptyBody')}
        title={t('fundingBelt.emptyTitle')}
      />
    )
  }

  const asked = results.find((r) => r.market === market)

  if (!own && asked?.pending) return <BeltSkeleton />

  // It did not answer, which is not the same as having no rate to give.
  if (!own && asked?.error) {
    return <VenuesSilent venues={[venue]} />
  }

  if (!own) {
    return (
      <PaneNotice
        body={t('fundingBelt.noRateBody', { venue: venue.label })}
        title={t('fundingBelt.noRateTitle')}
      />
    )
  }

  const notional =
    position?.notionalUsd ??
    (position && own.markPrice
      ? position.contracts * (position.contractSize ?? 1) * own.markPrice
      : null)
  const side = position?.side ?? 'long'
  const sized = notional !== null && notional > 0
  const costBase = sized ? notional : REFERENCE_NOTIONAL
  const nextCost = fundingCost(costBase, own.rate, side)
  const annual = own.annualized

  const points = history?.points ?? []
  const now = Date.now()
  const windows = [
    { key: '8h', ms: 8 * HOUR_MS },
    { key: '24h', ms: 24 * HOUR_MS },
    { key: '7d', ms: 7 * 24 * HOUR_MS },
  ] as const
  const week = points.filter((p) => p.ts >= now - 7 * 24 * HOUR_MS)
  const weekAverage = averageAnnualized(points, own.intervalHours, now)

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto"
      ref={ref}
    >
      <div className="flex shrink-0 flex-wrap gap-x-6 gap-y-5">
        <Cell
          label={t('fundingBelt.now', { hours: own.intervalHours })}
          width={148}
        >
          <p
            className={cn(
              BELT_FIGURE,
              own.rate >= 0 ? 'text-asset-perp-text' : 'text-foreground',
            )}
          >
            {own.rate > 0 ? '+' : ''}
            {ratePercent(own.rate)}
          </p>
          <p className="truncate text-[12.5px] text-muted-foreground">
            {own.rate >= 0
              ? t('fundingBelt.longsPay')
              : t('fundingBelt.shortsPay')}
          </p>
        </Cell>

        <Cell label={t('fundingBelt.nextPayment')} width={132}>
          <p className={BELT_FIGURE}>
            <FundingCountdown toMs={own.nextFundingMs ?? null} />
          </p>
          <p className="truncate text-[12.5px] text-muted-foreground">
            {nextCost === null
              ? t('funding.na')
              : sized
                ? t('fundingBelt.costYou', { amount: money(nextCost) })
                : t('fundingBelt.costPerReference', {
                    amount: money(nextCost),
                    notional: REFERENCE_NOTIONAL.toLocaleString(),
                  })}
          </p>
        </Cell>

        <Cell label={t('fundingBelt.annualised')} width={124}>
          <p className={BELT_FIGURE}>
            {annual === null ? t('funding.na') : signedPercent(annual)}
          </p>
          <p className="truncate text-[12.5px] text-muted-foreground">
            {weekAverage === null
              ? t('fundingBelt.noHistory')
              : t('fundingBelt.weekAverage', {
                  value: signedPercent(weekAverage),
                })}
          </p>
        </Cell>

        <Cell
          label={
            sized
              ? t('fundingBelt.paidLabel')
              : t('fundingBelt.paidLabelReference', {
                  notional: REFERENCE_NOTIONAL.toLocaleString(),
                })
          }
          width={168}
        >
          {/* Figure first, span of time under it, on the lines its neighbours
              keep: a strip two lines high still shows the figure. */}
          <div className="flex items-baseline gap-3 pt-[7px]">
            {windows.map((window) => {
              const summed = fundingOverWindow(points, window.ms, now)
              const cost =
                summed === null ? null : fundingCost(costBase, summed, side)
              return (
                <span className="min-w-0" key={window.key}>
                  <span
                    className={cn(
                      'block font-mono text-sm font-medium tabular-nums',
                      cost === null
                        ? 'text-muted-foreground'
                        : cost > 0
                          ? 'text-down'
                          : cost < 0
                            ? 'text-up'
                            : undefined,
                    )}
                  >
                    {cost === null ? t('funding.na') : money(cost)}
                  </span>
                  <span className="mt-1.5 block text-[12.5px] text-muted-foreground">
                    {window.key}
                  </span>
                </span>
              )
            })}
          </div>
        </Cell>

        <div className="min-w-[220px] flex-1">
          <p className="text-[12.5px] text-muted-foreground">
            {t('fundingBelt.otherVenues')}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {cells.length === 1 ? (
              <span className="text-[13px] text-muted-foreground">
                {t('fundingBelt.onlyVenue')}
              </span>
            ) : (
              cells.map((cell) => (
                <VenueChip
                  cell={cell}
                  cheapest={cheapestOf(cells) === cell.market}
                  current={cell.market === market}
                  key={cell.market}
                />
              ))
            )}
          </div>
        </div>
      </div>

      {roomy && week.length > 1 && <PaymentBars points={week} />}
    </div>
  )
}

// ── Pieces ────────────────────────────────────────────────────────────

function Cell({
  label,
  width,
  children,
}: {
  label: string
  width: number
  children: React.ReactNode
}) {
  return (
    <div
      // Separated by air, not by a rule. The width is what the figure needs,
      // and in a column the cells share the row out evenly.
      className="min-w-0 grow @min-[620px]/pane:grow-0"
      style={{ flexBasis: width }}
    >
      <p className="mb-1 truncate text-[12.5px] text-muted-foreground">
        {label}
      </p>
      {children}
    </div>
  )
}

/**
 * What every payment of the last week was: above the line longs paid, below it
 * shorts did.
 */
function PaymentBars({ points }: { points: Array<FundingPoint> }) {
  const { t, i18n } = useTranslation()
  const top = Math.max(0, ...points.map((p) => p.rate))
  const bottom = Math.min(0, ...points.map((p) => p.rate))
  const span = top - bottom || 1
  const zero = (top / span) * 100

  return (
    <figure className="flex max-h-[560px] min-h-0 flex-1 flex-col">
      <figcaption className="mb-2 shrink-0 text-[12.5px] text-muted-foreground">
        {t('fundingBelt.history')}
      </figcaption>
      <div className="relative flex min-h-0 flex-1 gap-[3px]">
        <span
          aria-hidden
          className="absolute inset-x-0 h-px bg-(--pane-rule)"
          style={{ top: `${zero}%` }}
        />
        {points.map((point) => {
          const size = (Math.abs(point.rate) / span) * 100
          return (
            <span
              className="group relative min-w-0 flex-1"
              key={point.ts}
              title={`${new Date(point.ts).toLocaleString(i18n.language, {
                weekday: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}  ${ratePercent(point.rate)}`}
            >
              <span
                className={cn(
                  'absolute inset-x-0 rounded-[3px] transition-opacity group-hover:opacity-70',
                  point.rate >= 0 ? 'bg-asset-perp' : 'bg-foreground/45',
                )}
                style={{
                  top: `${point.rate >= 0 ? zero - size : zero}%`,
                  height: `max(2px, ${size}%)`,
                }}
              />
            </span>
          )
        })}
      </div>
    </figure>
  )
}

/** The row's own shape while the venue answers. */
function BeltSkeleton() {
  const { t } = useTranslation()
  return (
    <div
      aria-busy
      className="flex h-full flex-wrap content-start gap-x-6 gap-y-5"
    >
      <SkeletonStatus label={t('funding.loading')} />
      {[148, 132, 124, 168].map((width, i) => (
        <span className="block" key={width} style={{ width }}>
          <Shimmer className="h-3 w-3/4" delayIndex={i} />
          <Shimmer className="mt-2.5 h-6 w-4/5" delayIndex={i} />
          <Shimmer className="mt-2.5 h-3 w-3/5" delayIndex={i} />
        </span>
      ))}
    </div>
  )
}

function VenueChip({
  cell,
  current,
  cheapest,
}: {
  cell: FundingCell
  current: boolean
  cheapest: boolean
}) {
  return (
    <span
      className={cn(
        'inline-flex h-7 shrink-0 items-center gap-2 rounded-pick bg-well px-2.5 text-[13px] whitespace-nowrap',
        current && 'bg-raised font-semibold',
        !current && cheapest && 'bg-asset-perp text-ink',
      )}
    >
      {cell.venueLabel}
      <span
        className={cn(
          'font-mono text-xs tabular-nums',
          !cheapest || current
            ? cell.rate >= 0
              ? 'text-asset-perp-text'
              : 'text-foreground'
            : undefined,
        )}
      >
        {ratePercent(cell.rate, 3)}
      </span>
    </span>
  )
}

/** Cheapest carry for a LONG: the lowest annualised rate on offer. */
function cheapestOf(cells: Array<FundingCell>): string | null {
  let best: FundingCell | null = null
  for (const cell of cells) {
    if (cell.annualized === null) continue
    if (!best || cell.annualized < best.annualized!) best = cell
  }
  return best?.market ?? null
}

/**
 * The trailing week's rates as one annualised figure.
 *
 * The average of the stamps, annualised, rather than the sum annualised: the
 * sum already covers a week, and putting it on a yearly footing means scaling
 * the typical stamp, not the total.
 */
function averageAnnualized(
  points: Array<{ ts: number; rate: number }>,
  intervalHours: number,
  now: number,
): number | null {
  const window = points.filter((p) => p.ts >= now - 7 * 24 * HOUR_MS)
  if (window.length === 0) return null
  const mean =
    window.reduce((total, point) => total + point.rate, 0) / window.length
  return annualizedFunding(mean, intervalHours)
}

/** A settle-currency amount, signed, at cent precision. */
function money(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return `${sign}$${Math.abs(value).toFixed(2)}`
}
