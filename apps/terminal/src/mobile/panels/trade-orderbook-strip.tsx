// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The Trade ticket's first element: a one-line read of the book, and the door
 * to the full one.
 *
 * It is a per-tick subscriber — one of the four the mobile budget allows — and
 * it is a LEAF for that reason. It renders its own row and nothing composed;
 * the ticket above it never re-renders because the spread moved.
 *
 * It also stays SHARP in the not-connected state (design screen 9). Nothing
 * about the market is hidden when the user has no key; only the part that
 * needs one is.
 *
 * DEPTH-INTENSITY DECISION: the full book grades every level by size
 * (`magnitude-intensity.ts`); this strip deliberately does not. It renders no
 * levels, only one best bid, one best ask, one spread and one split, and
 * an intensity ramp needs a column of neighbours to mean anything. The split
 * ground already encodes which side is heavier, so tinting it by size would
 * paint the same variable twice and make a wide spread look like a deep book.
 * The strip's job is to say "the book is there, tap it"; the grading lives one
 * tap away where there is something to compare against.
 */
import { memo } from 'react'
import { BookOpen, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useMobileOrderbook } from '../lib/use-mobile-orderbook'
import { PRESS } from '../primitives/press'
import { useMobileFocus } from '../mobile-focus-context'
import { formatBookPrice, formatPredictionBookPrice } from '@/lib/format-price'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { useSelectedTradingOver } from '@/lib/predictions/desk-context'

/** Deep enough for an honest pressure split, cheap enough to group per tick. */
const PRESSURE_ROWS = 20

/**
 * Prices at the precision this one row can afford.
 *
 * The design's strip reads `64,317.8 / 64,318.6` — one decimal on a
 * five-figure price — and that is not a rounding of convenience: four numbers,
 * a label and a chevron have to share 402px, and `formatBookPrice`'s two (or
 * four) decimals push the spread into an ellipsis. The full book, which has a
 * column each, keeps every digit.
 */
function formatStripPrice(value: number, prediction: boolean): string {
  // A probability never needs the thousands branch and never wants the
  // trimmed decimals — "53¢" is already the shortest true reading.
  if (prediction) return formatPredictionBookPrice(value)
  if (value >= 1000) {
    return value.toLocaleString(undefined, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })
  }
  return trimZeros(formatBookPrice(value))
}

function formatSpread(value: number, prediction: boolean): string {
  if (prediction) return formatPredictionBookPrice(value)
  return value >= 1 ? value.toFixed(2) : trimZeros(formatBookPrice(value))
}

/**
 * `formatBookPrice` pads to a fixed width so a column of prices lines up. In a
 * single row there is no column to line up with, and "spread 0.400000" spends
 * six characters saying nothing.
 */
function trimZeros(formatted: string): string {
  const n = Number(formatted)
  return Number.isFinite(n) ? String(n) : formatted
}

export const TradeOrderbookStrip = memo(function TradeOrderbookStrip({
  onOpen,
}: {
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const tradingOver = useSelectedTradingOver()
  const { bestBid, bestAsk, spread, buyPct, ready } =
    useMobileOrderbook(PRESSURE_ROWS)
  const { focusedPair, focusedVenue } = useMobileFocus()
  const prediction = useIsPredictionPair(focusedPair, focusedVenue)

  return (
    <button
      aria-label={t('mobile.trade.openBook')}
      className="pl-press relative flex h-[52px] w-full items-center gap-2.5 overflow-hidden rounded-board bg-well px-3.5 text-left"
      onClick={onOpen}
      type="button"
      // Stateless DOM writes, so this stays off the render path: the strip is
      // on the per-tick allowlist and re-renders on every book update.
      {...PRESS}
    >
      {/* Which side is heavier, as the ground of the row. The same split as
          the full book's own bar, so the two never disagree. */}
      <span
        aria-hidden
        className="absolute inset-0 flex transition-opacity duration-300"
        style={{ opacity: ready ? 1 : 0 }}
      >
        <span
          className="bg-up-wash transition-[flex-basis] duration-500 ease-settle motion-reduce:transition-none"
          style={{ flexBasis: `${ready ? buyPct : 50}%` }}
        />
        <span className="flex-1 bg-down-wash" />
      </span>
      <BookOpen aria-hidden className="relative size-[18px] shrink-0" />
      <span className="relative min-w-0 flex-1">
        <span className="block truncate text-base leading-tight font-medium">
          {t('mobile.shell.overlays.orderbook')}
        </span>
        <span className="block truncate text-xs leading-tight text-quiet tabular-nums">
          {spread
            ? t('mobile.trade.spread', {
                value: formatSpread(spread.value, prediction),
              })
            : tradingOver
              ? t('eventHeader.outcomeClosed')
              : t('mobile.trade.bookLoading')}
        </span>
      </span>
      <span className="relative shrink-0 font-mono text-[13.5px] font-medium tabular-nums">
        <span className="text-up">
          {bestBid == null ? '--' : formatStripPrice(bestBid, prediction)}
        </span>
        <span className="px-1 text-quiet">/</span>
        <span className="text-down">
          {bestAsk == null ? '--' : formatStripPrice(bestAsk, prediction)}
        </span>
      </span>
      <ChevronRight
        aria-hidden
        className="relative size-4 shrink-0 text-quiet"
      />
    </button>
  )
})
