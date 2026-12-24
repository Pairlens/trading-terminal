// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One window, watched rather than scanned.
 *
 * The question people open these contracts with is "is BTC going to be above
 * 71,860 in four minutes": two numbers, a clock and a direction. So the card
 * is the price, the clock, a shape that says which side is winning, and the
 * two answers with what each one pays.
 *
 * What it can show that neither venue can is the settlement reference beside a
 * tape that is actually live. The scanner prices off bulk ticker snapshots on
 * a sixty-second REST cadence, which is fine for ranking thirteen rows and
 * useless in the last minute of a fifteen-minute window, so the focused asset,
 * and only the focused asset, gets a real ticker subscription and a real trade
 * feed. Swapping assets swaps the subscription.
 *
 * Render discipline. The ticker context ticks several times a second and this
 * card reads it directly, which is allowed because the price readout IS the
 * subject and the card is a leaf. What must not follow the tick is the CHART:
 * its path is rebuilt from the whole series, so live samples enter on a
 * one-second timer through `appendSample`, which hands back the same array when
 * the price has not moved and lets React bail out of the render entirely.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp } from 'lucide-react'

import { cn } from '@pairlens/ui'

import type { PredictionUpDownLeg } from '@pairlens/shared/instrument-types'
import type { Candle } from '@pairlens/shared/types'
import type { ChartWindow, SpotPoint } from '@/lib/predictions/updown-focus'
import type { UpDownRow } from '@/lib/predictions/crypto-updown'
import { UpDownLiveChart } from '@/components/predictions/updown-live-chart'
import { UpDownTape } from '@/components/predictions/updown-tape'
import {
  useUpDownSeedCandles,
  useUpDownSpotVenue,
} from '@/hooks/use-crypto-updown'
import { useRoom } from '@/hooks/use-room'
import { useTickerStream } from '@/hooks/use-ticker-stream'
import { useTradesStream } from '@/hooks/use-trades-stream'
import {
  formatWindowCountdown,
  urgencyOf,
} from '@/lib/predictions/crypto-updown'
import {
  SAMPLE_MS,
  appendSample,
  chartWindow,
  payoutMultiple,
  seedSeries,
  seriesBounds,
  sideOfTarget,
  spotText,
} from '@/lib/predictions/updown-focus'
import { usePredictionSelect } from '@/lib/predictions/navigate'
import { formatPredictionPrice } from '@/lib/format-price'
import { track } from '@/lib/analytics-events'

/** From here on the card puts its answers beside the chart, not under it. */
const SIDE_BY_SIDE = 620

/** Tall enough for the single prints under everything else. */
const ROOM_FOR_PRINTS = 700

export function UpDownFocusCard({ row, now }: { row: UpDownRow; now: number }) {
  const { t } = useTranslation()
  const select = usePredictionSelect()
  const pair = row.meta.spotPair
  const spotVenue = useUpDownSpotVenue(pair)
  const { ticker } = useTickerStream({
    market: spotVenue.market,
    pairKey: pair,
  })
  const { trades } = useTradesStream({
    market: spotVenue.market,
    pairKey: pair,
  })
  const span = useMemo(() => chartWindow(row, now), [row, now])
  const candles = useUpDownSeedCandles(
    pair,
    spotVenue.market,
    span.seedTimeframe,
  )

  // The streaming price wins over the bulk snapshot the scanner priced from:
  // the snapshot is up to a minute old, and the last minute is the whole game.
  const spot = ticker?.last ?? row.spot
  const reference = row.reference
  const side = sideOfTarget(spot, reference)
  const series = useSpotSeries(row, span, candles, ticker?.last ?? null)
  const bounds = useMemo(
    () => seriesBounds(series, reference),
    [series, reference],
  )

  const [wideRef, wide] = useRoom({ width: SIDE_BY_SIDE })
  const [tallRef, tall] = useRoom({ height: ROOM_FOR_PRINTS })

  const delta =
    spot !== undefined && reference !== undefined ? spot - reference : undefined
  const deltaPct =
    delta !== undefined && reference ? delta / reference : undefined

  const openLeg = (leg: PredictionUpDownLeg) => {
    track('prediction_updown_opened', {
      venue: row.venue,
      horizon: row.meta.horizon,
      hasModel: row.modelUp !== undefined,
      view: 'focus',
    })
    // Straight to the leg where the event publishes one, which is what the
    // venues' own Up/Down buttons do. A market the summary did not carry falls
    // back to the question rather than guessing a key the connector must serve.
    const market = row.event.markets.find((m) => m.id === row.meta.marketId)
    if (market) {
      select.select({
        venue: row.venue,
        event: row.event,
        market,
        pairKey: leg.pairKey,
        label: leg.label,
        surface: 'board',
      })
      return
    }
    select.openEvent({ venue: row.venue, event: row.event })
  }

  const priceText = spot === undefined ? '--' : spotText(spot)
  const clockText = formatWindowCountdown(row.msToClose)
  const tone =
    side === 'below' ? 'text-down' : side === 'above' ? 'text-up' : undefined

  return (
    <div className="flex min-h-0 flex-1 overflow-y-auto" ref={tallRef}>
      <div
        className={cn('flex min-w-0 flex-1 gap-3', wide ? 'gap-4' : 'flex-col')}
        ref={wideRef}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="@container shrink-0">
            {/* Two numbers share the row, so they share the size as well: as
                big as the longer day leaves them, and never past 46px. */}
            <div
              className="flex items-end justify-between gap-4 whitespace-nowrap"
              style={{
                fontSize: `clamp(20px, calc((100cqi - 18px) / ${((priceText.length + clockText.length) * 0.51).toFixed(2)}), 46px)`,
              }}
            >
              <div className="min-w-0">
                <Label>
                  {t('cryptoUpDown.focus.assetOn', {
                    asset: row.meta.asset,
                    venue: spotVenue.label,
                  })}
                </Label>
                <Big className={tone}>{priceText}</Big>
                <Below className={tone}>
                  {delta === undefined
                    ? '--'
                    : `${signedGap(delta, reference)} (${signedPct(deltaPct)})`}
                </Below>
              </div>
              <div className="text-right">
                <Label>{t('cryptoUpDown.focus.closesIn')}</Label>
                <Big
                  // The last minute is written as something that waits for
                  // you. Red stays with the price.
                  className={cn(
                    'ml-auto',
                    urgencyOf(row.msToClose) === 'closing' &&
                      '-mr-1 rounded-[9px] bg-solid px-1.5 pt-0.5 pb-1 text-solid-foreground',
                  )}
                >
                  {clockText}
                </Big>
                <Below>{t(`cryptoUpDown.window.${row.meta.horizon}`)}</Below>
              </div>
            </div>
          </div>

          <UpDownLiveChart
            bounds={bounds}
            fromMs={span.fromMs}
            points={series}
            reference={reference}
            referenceExact={row.meta.referenceExact ?? true}
            referenceNote={
              row.meta.referenceExact
                ? t('cryptoUpDown.referenceTooltip', {
                    source: row.meta.settlementSource,
                  })
                : t('cryptoUpDown.referenceApproxTooltip', {
                    source: row.meta.settlementSource,
                  })
            }
            side={side}
            toMs={span.toMs}
          />
        </div>

        <div
          className={cn(
            'flex flex-col gap-2.5',
            wide ? 'min-h-0 w-[264px] shrink-0' : 'shrink-0',
          )}
        >
          <div className="grid shrink-0 grid-cols-2 gap-2">
            <SideButton
              leg={row.meta.up}
              onSelect={() => openLeg(row.meta.up)}
              price={row.marketUp}
              side="up"
            />
            <SideButton
              leg={row.meta.down}
              onSelect={() => openLeg(row.meta.down)}
              price={downPrice(row)}
              side="down"
            />
          </div>

          <ModelLine row={row} />
          <Settles row={row} />
          <UpDownTape
            prints={wide || tall}
            trades={trades}
            venueLabel={spotVenue.label}
          />
        </div>
      </div>
    </div>
  )
}

// ── Live series ───────────────────────────────────────────────────────

const BAR_MS = { '1m': 60_000, '15m': 15 * 60_000 }

/**
 * The chart's series: candles for the shape, live samples for the edge.
 *
 * Seeded ONCE per window, and once more when a day-long window moves in on its
 * end and wants finer bars. Seeding again from a later answer would throw away
 * the live samples taken since, the exact points the last minute of a window
 * is read for.
 */
function useSpotSeries(
  row: UpDownRow,
  span: ChartWindow,
  candles: Array<Candle> | undefined,
  live: number | null,
): Array<SpotPoint> {
  const [series, setSeries] = useState<Array<SpotPoint>>([])
  const seeded = useRef<string | null>(null)
  const chart = `${row.key}:${span.seedTimeframe}`

  // Refs so the sampling timer is installed once. A dependency on the price
  // would rebuild the interval on every tick, which is the one thing that
  // would let tape rate back into the chart.
  const liveRef = useRef(live)
  liveRef.current = live
  const spanRef = useRef(span)
  spanRef.current = span

  // Declared FIRST so a new chart clears before the seed below refills.
  useEffect(() => {
    seeded.current = null
    setSeries([])
  }, [chart])

  useEffect(() => {
    if (!candles || candles.length === 0 || seeded.current === chart) return
    seeded.current = chart
    const { fromMs, seedTimeframe } = spanRef.current
    setSeries(seedSeries(candles, fromMs, Date.now(), BAR_MS[seedTimeframe]))
  }, [candles, chart])

  useEffect(() => {
    const timer = setInterval(() => {
      const price = liveRef.current
      if (price === null || !Number.isFinite(price)) return
      const { fromMs, stepMs } = spanRef.current
      setSeries((prev) =>
        appendSample(prev, { ts: Date.now(), price }, fromMs, stepMs),
      )
    }, SAMPLE_MS)
    return () => clearInterval(timer)
  }, [])

  return series
}

// ── Pieces ────────────────────────────────────────────────────────────

function Label({ children }: { children: React.ReactNode }) {
  return (
    <p className="truncate text-[12.5px] leading-none text-muted-foreground">
      {children}
    </p>
  )
}

function Big({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <p
      className={cn(
        'mt-[7px] block w-fit font-display text-[1em] leading-[0.9] font-semibold tracking-[-0.055em] tabular-nums',
        className,
      )}
    >
      {children}
    </p>
  )
}

function Below({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <p
      className={cn(
        'mt-2 font-mono text-xs leading-none font-medium tabular-nums',
        className ?? 'text-muted-foreground',
      )}
    >
      {children}
    </p>
  )
}

/**
 * One side of the contract, priced the way a venue prices it: the probability
 * in cents, and what it pays if it lands.
 *
 * The fill behind the label is the probability itself, so the two buttons read
 * as a split of one bar without being one, which they must not be: the two
 * prices are quoted independently and rarely sum to exactly a dollar.
 */
function SideButton({
  side,
  leg,
  price,
  onSelect,
}: {
  side: 'up' | 'down'
  leg: PredictionUpDownLeg
  price: number | undefined
  onSelect: () => void
}) {
  const { t } = useTranslation()
  const up = side === 'up'
  const Icon = up ? ArrowUp : ArrowDown
  const wash = up ? 'bg-up-wash' : 'bg-down-wash'
  const multiple = payoutMultiple(price)

  return (
    <button
      className={cn(
        'relative overflow-hidden rounded-xl px-3.5 py-[11px] text-left transition-transform duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-[3px]',
        wash,
        up ? 'text-up' : 'text-down',
      )}
      onClick={onSelect}
      type="button"
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-y-0 left-0 transition-[width] duration-500',
          wash,
        )}
        style={{ width: `${((price ?? 0) * 100).toFixed(1)}%` }}
      />
      <span className="relative flex items-center gap-1 text-[12.5px] leading-none font-semibold">
        <Icon aria-hidden="true" className="size-3.5" strokeWidth={2.75} />
        {leg.label}
      </span>
      <span className="relative mt-2.5 block font-display text-[32px] leading-[0.9] font-semibold tracking-[-0.05em] tabular-nums">
        {price === undefined ? '--' : formatPredictionPrice(price)}
      </span>
      <span className="relative mt-2 block text-[12.5px] leading-none font-semibold tabular-nums">
        {multiple === undefined
          ? t('cryptoUpDown.focus.noBook')
          : t('cryptoUpDown.focus.payout', { value: multiple.toFixed(2) })}
      </span>
    </button>
  )
}

/**
 * The model, kept but demoted: still the thing neither venue can print, and
 * still not what someone opens this card to read.
 */
function ModelLine({ row }: { row: UpDownRow }) {
  const { t } = useTranslation()
  if (row.modelUp === undefined) return null

  return (
    <div
      className="flex shrink-0 items-baseline justify-between gap-2 rounded-chip bg-well px-3 py-2 text-[12.5px] leading-none"
      title={
        row.sigma === undefined
          ? undefined
          : t('cryptoUpDown.modelTooltip', {
              sigma: Math.round(row.sigma * 100),
            })
      }
    >
      <span className="tabular-nums">
        {t('cryptoUpDown.focus.modelSays', {
          value: formatPredictionPrice(row.modelUp),
        })}
      </span>
      {/* The edge is withheld rather than blanked when the venue's quote has
          gone stale, and the line says which of the two it is: a missing edge
          with no explanation reads as "no disagreement", which is the opposite
          of what a parked poll means. */}
      {row.quoteStale ? (
        <span className="text-muted-foreground">
          {t('cryptoUpDown.focus.oddsStale')}
        </span>
      ) : row.edge === undefined ? null : (
        <span
          className={cn(
            'font-semibold tabular-nums',
            row.edge >= 0 ? 'text-up' : 'text-down',
          )}
        >
          {t('cryptoUpDown.focus.edge', {
            value: `${row.edge >= 0 ? '+' : '-'}${Math.abs(row.edge * 100).toFixed(1)}`,
          })}
        </span>
      )}
    </div>
  )
}

/** Polymarket's own source, which is worth saying in words. */
const CHAINLINK_AVERAGE = /^Chainlink (\w+)\/USD 60s TWAP$/

/** What the contract is measured by, and on which venue it trades. */
function Settles({ row }: { row: UpDownRow }) {
  const { t } = useTranslation()
  const average = CHAINLINK_AVERAGE.exec(row.meta.settlementSource)
  return (
    <p
      className="shrink-0 text-[12.5px] leading-snug text-muted-foreground"
      title={
        average
          ? t('cryptoUpDown.focus.settlesChainlink', {
              venue: row.venueLabel,
              asset: average[1],
            })
          : undefined
      }
    >
      {average
        ? t('cryptoUpDown.focus.settlesAverage', { venue: row.venueLabel })
        : t('cryptoUpDown.focus.settles', {
            venue: row.venueLabel,
            source: row.meta.settlementSource,
          })}
    </p>
  )
}

// ── Formatting ────────────────────────────────────────────────────────

/**
 * The Down price.
 *
 * Taken from the venue where it quotes one, and derived from Up where it does
 * not: Polymarket quotes both legs, Kalshi's book is one-sided on a decided
 * window. A complement is what the contract IS, and the card would otherwise
 * show a dash beside a 92¢ Up.
 */
function downPrice(row: UpDownRow): number | undefined {
  if (row.meta.down.price !== undefined) return row.meta.down.price
  if (row.marketUp === undefined) return undefined
  return 1 - row.marketUp
}

function signedGap(value: number, level: number | undefined): string {
  return `${value >= 0 ? '+' : '-'}${spotText(Math.abs(value), level ?? value)}`
}

function signedPct(fraction: number | undefined): string {
  if (fraction === undefined) return '--'
  const percent = Math.abs(fraction * 100)
  return `${fraction >= 0 ? '+' : '-'}${percent.toFixed(percent < 0.1 ? 3 : 2)}%`
}
