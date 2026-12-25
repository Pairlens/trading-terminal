// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The book at phone density: asks, the price with its spread, bids, and which
 * side is heavier where a thumb is.
 *
 * The grouping and cumulative maths is the desktop pane's, imported rather than
 * re-derived (`useMobileOrderbook`). Everything here is the presentation the
 * phone needs and the pane cannot give: rows you can read at arm's length, as
 * many of them as the screen has room for, and steps picked from a row under
 * the title instead of a menu.
 *
 * It is one of the four components allowed to subscribe to a per-tick stream.
 * Rows are memoized on their own values so a single changing level repaints one
 * row, not twenty.
 *
 * The middle column is the pane's size/value switch, at a phone's tap size: it
 * names the reading in force and a tap swaps base size for the quote notional
 * it is worth, Total and the depth bars following it.
 *
 * Depth colouring is the desktop pane's, not a phone-sized approximation of it:
 * the bar's WIDTH is cumulative depth and its COLOUR STRENGTH is that level's
 * own size against `magnitude-intensity.ts`'s median-multiple reference. Two
 * variables on two channels, so a wall deep in the book still reads as a wall
 * where the cumulative bar is already near full width.
 */
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpDown, ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { FullScreenOverlay } from '../primitives/full-screen-overlay'
import { Picks } from '../primitives/phone-kit'
import { ScreenNote } from '../primitives/screen-note'
import { PRESS } from '../primitives/press'
import { priceEms } from '../lib/price-width'
import { useMobileOrderbook } from '../lib/use-mobile-orderbook'
import { useMobileFocus } from '../mobile-focus-context'
import type { MobileBookRow } from '../lib/use-mobile-orderbook'
import type { MobileOverlay } from '../mobile-focus-context'
import type { BookMetric } from '@/hooks/use-orderbook-metric'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { useSelectedTradingOver } from '@/lib/predictions/desk-context'
import { formatPredictionBookPrice } from '@/lib/format-price'
import { useOrderbookMetric } from '@/hooks/use-orderbook-metric'
import { useInstrumentName } from '@/lib/assistant-core/use-looking-at'
import { useOptionalTickerData } from '@/lib/chart-terminal-context'
import {
  formatAmount,
  formatSpreadPercent,
} from '@/components/terminal/orderbook-pane'
import {
  magnitudeFillColor,
  magnitudeIntensity,
  magnitudeTextColor,
} from '@/components/terminal/magnitude-intensity'

/** The phone's row: the pane's 19px is a mouse density. */
const ROW_HEIGHT = 28
/** A tall screen that is just short of another row spreads the ones it has. */
const ROW_AT_MOST = 32
/** Column header + the price + which side is heavier. */
const CHROME_HEIGHT = 36 + 74 + 58
const DEFAULT_ROWS_PER_SIDE = 10

type OrderbookScreenProps = {
  overlay: Extract<MobileOverlay, { kind: 'orderbook' }>
  onClose: () => void
}

function formatTick(tick: number): string {
  if (tick >= 1) return tick.toLocaleString()
  return String(parseFloat(tick.toPrecision(2)))
}

export default function OrderbookScreen({ onClose }: OrderbookScreenProps) {
  const { t, i18n } = useTranslation()
  const tradingOver = useSelectedTradingOver()
  const [fit, setFit] = useState({
    rows: DEFAULT_ROWS_PER_SIDE,
    height: ROW_HEIGHT,
  })
  const [stepsOpen, setStepsOpen] = useState(false)
  // The same stored preference the desktop pane reads: a book opened on the
  // phone shows the reading the laptop was left on, and vice versa.
  const [metric, setMetric] = useOrderbookMetric()
  const bodyRef = useRef<HTMLDivElement | null>(null)

  // The row in the middle names the LAST TRADE, not the best bid: it is the
  // price the market actually printed. This screen is one of the four
  // components allowed to read a per-tick context directly.
  const ticker = useOptionalTickerData()

  const book = useMobileOrderbook(fit.rows, metric)
  const {
    asks,
    bids,
    bestBid,
    maxCumulative,
    amountReference,
    spread,
    buyPct,
    sellPct,
    tickOptions,
    tickIndex,
    tickSize,
    isAuto,
    setTickIndex,
    decimals,
    ready,
  } = book

  // Row count comes from the real container, so a small phone shows fewer rows
  // instead of a book that scrolls past the price.
  useEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const side = (entry.contentRect.height - CHROME_HEIGHT) / 2
      const rows = Math.max(4, Math.floor(side / ROW_HEIGHT))
      setFit({
        rows,
        height: Math.min(ROW_AT_MOST, Math.max(24, Math.floor(side / rows))),
      })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const { focusedPair, focusedVenue } = useMobileFocus()
  const prediction = useIsPredictionPair(focusedPair, focusedVenue)
  const { symbol } = useInstrumentName(focusedPair, focusedVenue)
  const unit = prediction
    ? null
    : metric === 'value'
      ? focusedPair.split('-')[1]
      : symbol

  const formatPrice = useCallback(
    (price: number) =>
      // A probability book is quoted in cents on both venues; the decimals
      // inferred from the live tick would render 0.5300 instead.
      prediction
        ? formatPredictionBookPrice(price)
        : price.toLocaleString(i18n.language, {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          }),
    [i18n.language, decimals, prediction],
  )

  const lastPrice = ticker?.lastTradePrice ?? ticker?.midPrice ?? bestBid
  const price = lastPrice == null ? '--' : formatPrice(lastPrice)
  // The key always names the step in force, even when it was chosen
  // automatically: that number explains every price on screen.
  const step = tickOptions[tickIndex] ?? tickSize

  return (
    <FullScreenOverlay
      actions={
        tickOptions.length > 0 ? (
          <button
            aria-expanded={stepsOpen}
            className={cn(
              'pl-press -mr-1 flex h-11 items-center gap-1.5 rounded-xl px-3.5 text-[15px] font-medium',
              stepsOpen
                ? 'bg-solid text-solid-foreground'
                : 'bg-well text-foreground',
            )}
            onClick={() => setStepsOpen((open) => !open)}
            type="button"
            {...PRESS}
          >
            {t('terminal.orderbook.steps', { size: formatTick(step) })}
            <ChevronDown
              aria-hidden
              className={cn(
                'size-4 transition-transform duration-300 ease-settle motion-reduce:transition-none',
                stepsOpen && 'rotate-180',
              )}
            />
          </button>
        ) : undefined
      }
      onBack={onClose}
      title={t('mobile.shell.overlays.orderbook')}
    >
      <div className="-mb-6 flex h-[calc(100%+24px)] flex-col">
        <div
          className={cn(
            'grid shrink-0 transition-[grid-template-rows,opacity] duration-300 ease-settle motion-reduce:transition-none',
            stepsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr] opacity-0',
          )}
          inert={!stepsOpen}
        >
          <div className="min-h-0 overflow-hidden">
            <Picks
              className="px-4 pt-0.5 pb-2"
              items={[
                { id: 'auto', label: t('terminal.orderbook.stepsAuto') },
                ...tickOptions.map((tick, index) => ({
                  id: String(index),
                  label: (
                    <span className="tabular-nums">{formatTick(tick)}</span>
                  ),
                })),
              ]}
              label={t('terminal.orderbook.stepsAuto')}
              onPick={(id) => {
                setTickIndex(id === 'auto' ? null : Number(id))
                setStepsOpen(false)
              }}
              value={isAuto ? 'auto' : String(tickIndex)}
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col" ref={bodyRef}>
          <div className="grid h-9 shrink-0 grid-cols-[1.1fr_1.1fr_1fr] items-center px-4 text-[13px] text-quiet">
            <span>{t('terminal.columns.price')}</span>
            <button
              aria-label={`${t('terminal.columns.size')} / ${t('terminal.columns.value')}`}
              aria-pressed={metric === 'value'}
              className="pl-press pl-hit-44 relative -mr-2 flex h-[30px] min-w-0 items-center gap-1 justify-self-end rounded-pick bg-well px-2 text-foreground"
              onClick={() =>
                setMetric((current) => (current === 'size' ? 'value' : 'size'))
              }
              type="button"
              {...PRESS}
            >
              <span className="min-w-0 truncate">
                {metric === 'value'
                  ? t('terminal.columns.value')
                  : t('terminal.columns.size')}
                {unit ? `, ${unit}` : ''}
              </span>
              <ArrowUpDown aria-hidden className="size-3 shrink-0 rotate-90" />
            </button>
            <span className="text-right">{t('terminal.columns.total')}</span>
          </div>

          {!ready ? (
            <div className="flex-1 px-4">
              {tradingOver ? (
                <ScreenNote
                  body={t('terminal.orderbook.tradingOverBody')}
                  title={t('eventHeader.outcomeClosed')}
                />
              ) : (
                <ScreenNote title={t('mobile.trade.bookLoading')} />
              )}
            </div>
          ) : (
            <>
              {/* Asks: worst price at the top, best ask against the price */}
              <div className="flex flex-1 flex-col justify-end overflow-hidden">
                {asks.length === 0 ? (
                  <SideEmpty prediction={prediction} side="asks" />
                ) : (
                  asks.map((row) => (
                    <BookRow
                      amountReference={amountReference}
                      formatPrice={formatPrice}
                      height={fit.height}
                      key={row.price}
                      maxCumulative={maxCumulative}
                      metric={metric}
                      row={row}
                      side="ask"
                    />
                  ))
                )}
              </div>

              <div className="flex h-[74px] shrink-0 items-center gap-3 px-4">
                <span
                  className="-ml-0.5 shrink-0 font-display leading-none font-bold tracking-[-0.06em] tabular-nums"
                  style={{
                    fontSize: `min(54px, calc((min(100vw, 480px) - 118px) / ${priceEms(price)}))`,
                  }}
                >
                  {price}
                </span>
                {spread ? (
                  <span className="min-w-0 pt-1 text-sm leading-tight text-quiet">
                    {t('terminal.orderbook.spread', {
                      spread: prediction
                        ? formatPredictionBookPrice(spread.value)
                        : Number(spread.value.toPrecision(4)).toLocaleString(
                            i18n.language,
                            { maximumFractionDigits: 10 },
                          ),
                    })}
                    <span className="block tabular-nums">
                      {formatSpreadPercent(spread.pct, i18n.language)}
                    </span>
                  </span>
                ) : null}
              </div>

              {/* Bids: best bid against the price */}
              <div className="flex flex-1 flex-col overflow-hidden">
                {bids.length === 0 ? (
                  <SideEmpty prediction={prediction} side="bids" />
                ) : (
                  bids.map((row) => (
                    <BookRow
                      amountReference={amountReference}
                      formatPrice={formatPrice}
                      height={fit.height}
                      key={row.price}
                      maxCumulative={maxCumulative}
                      metric={metric}
                      row={row}
                      side="bid"
                    />
                  ))
                )}
              </div>
            </>
          )}

          {/* Which side is heavier, in thumb reach */}
          <div
            className={cn(
              'h-[58px] shrink-0 px-4 pt-2.5 transition-opacity duration-300',
              !ready && 'opacity-0',
            )}
          >
            <div aria-hidden className="flex h-2.5 gap-1">
              <div
                className="rounded-full bg-up-fill transition-[flex-basis] duration-300 motion-reduce:transition-none"
                style={{ flex: `0 0 ${ready ? buyPct : 50}%` }}
              />
              <div className="flex-1 rounded-full bg-down-fill" />
            </div>
            <div className="mt-2 flex items-center justify-between text-[13.5px] leading-none font-medium tabular-nums">
              <span>
                {t('mobile.trade.buyersShare', { pct: buyPct.toFixed(1) })}
              </span>
              <span>
                {t('mobile.trade.sellersShare', { pct: sellPct.toFixed(1) })}
              </span>
            </div>
          </div>
        </div>
      </div>
    </FullScreenOverlay>
  )
}

/**
 * The phone's copy of the desktop pane's `BookSideEmpty`, same words from the
 * same keys.
 *
 * A one-sided book is a fault on a spot pair and ordinary on an event
 * contract: nobody sells a leg that has already won and nobody bids for one
 * that has already lost. So only a prediction gets the second line.
 */
function SideEmpty({
  side,
  prediction,
}: {
  side: 'bids' | 'asks'
  prediction: boolean
}) {
  const { t } = useTranslation()

  return (
    <div className="flex h-full flex-col justify-center gap-1 px-4">
      <span className="font-display text-lg leading-tight font-semibold tracking-[-0.03em]">
        {side === 'asks'
          ? t('terminal.orderbook.noAsks')
          : t('terminal.orderbook.noBids')}
      </span>
      {prediction && (
        <span className="text-[15px] leading-snug text-quiet">
          {side === 'asks'
            ? t('terminal.orderbook.noAsksPrediction')
            : t('terminal.orderbook.noBidsPrediction')}
        </span>
      )}
    </div>
  )
}

const BookRow = memo(
  function BookRow({
    row,
    maxCumulative,
    amountReference,
    metric,
    side,
    height,
    formatPrice,
  }: {
    row: MobileBookRow
    maxCumulative: number
    amountReference: number
    metric: BookMetric
    side: 'bid' | 'ask'
    height: number
    formatPrice: (price: number) => string
  }) {
    const depthPct =
      maxCumulative > 0 ? (row.cumulative / maxCumulative) * 100 : 0
    // Length is cumulative depth; strength is THIS level's own amount. The two
    // are independent on purpose, see the file header.
    const intensity = magnitudeIntensity(row.amount, amountReference)

    return (
      <div
        className="relative grid shrink-0 grid-cols-[1.1fr_1.1fr_1fr] items-center px-4 font-mono text-[15px] tabular-nums"
        style={{ height }}
      >
        <div
          aria-hidden
          className="absolute inset-y-px left-2 rounded-[6px]"
          style={{
            width: `calc((100% - 16px) * ${(depthPct / 100).toFixed(4)})`,
            backgroundColor: magnitudeFillColor(
              side === 'bid' ? 'up' : 'down',
              intensity,
            ),
            // Colour eases on the same curve as width so a level filling in
            // reads as one motion, not a resize plus a separate flash.
            transition: 'width 300ms ease-out, background-color 300ms ease-out',
          }}
        />
        <span
          className={cn('relative', side === 'bid' ? 'text-up' : 'text-down')}
        >
          {formatPrice(row.price)}
        </span>
        <span
          className="relative text-right"
          style={{
            color: magnitudeTextColor(intensity),
            transition: 'color 300ms ease-out',
          }}
        >
          {formatAmount(row.amount, metric)}
        </span>
        <span className="relative text-right text-quiet">
          {formatAmount(row.cumulative, metric)}
        </span>
      </div>
    )
  },
  (prev, next) =>
    prev.row.price === next.row.price &&
    prev.row.amount === next.row.amount &&
    prev.row.cumulative === next.row.cumulative &&
    prev.maxCumulative === next.maxCumulative &&
    prev.amountReference === next.amountReference &&
    prev.metric === next.metric &&
    prev.side === next.side &&
    prev.height === next.height &&
    prev.formatPrice === next.formatPrice,
)
