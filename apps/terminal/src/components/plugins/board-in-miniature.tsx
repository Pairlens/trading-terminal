// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A board in miniature, to put the colours of a theme on. It reads the theme
 * of the element around it and knows nothing of plugins, so the welcome tour,
 * which runs before there are any, can draw it too.
 */
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

/** BTC-USDT, 15 minutes, 22 and 23 December 2026. Open, high, low, close. */
const CANDLES: ReadonlyArray<readonly [number, number, number, number]> = [
  [9, 19, 8, 19],
  [19, 22, 14, 14],
  [14, 24, 13, 18],
  [18, 26, 15, 23],
  [23, 28, 20, 23],
  [23, 27, 15, 21],
  [21, 30, 18, 28],
  [28, 29, 23, 27],
  [27, 31, 13, 13],
  [13, 20, 13, 16],
  [16, 26, 15, 21],
  [21, 23, 18, 18],
  [18, 18, 10, 11],
  [11, 11, 0, 2],
  [3, 6, 0, 6],
  [5, 11, 4, 5],
  [5, 7, 2, 4],
  [4, 11, 2, 11],
  [11, 16, 10, 15],
  [15, 17, 11, 15],
  [15, 17, 10, 11],
  [11, 15, 10, 14],
  [14, 19, 14, 15],
  [15, 27, 15, 21],
  [21, 26, 20, 21],
  [21, 74, 21, 71],
  [71, 84, 58, 77],
  [77, 92, 68, 91],
  [91, 113, 83, 108],
  [108, 129, 94, 123],
  [123, 131, 116, 120],
  [120, 142, 118, 133],
  [133, 167, 130, 159],
  [159, 200, 155, 159],
  [159, 172, 143, 149],
  [149, 169, 149, 164],
  [164, 165, 146, 153],
  [153, 156, 138, 141],
  [141, 142, 128, 129],
  [129, 139, 129, 133],
  [133, 137, 122, 126],
  [126, 127, 110, 114],
  [114, 117, 103, 115],
  [115, 116, 107, 109],
  [109, 112, 98, 106],
  [106, 108, 105, 105],
]

/** How much waits at each price, asks first. In percent. */
export const BOOK_WIDTHS = [
  96, 82, 88, 61, 70, 44, 52, 30, 18, 14, 34, 40, 58, 49, 76, 68, 90, 84,
]

function candlePaths(): { up: string; down: string } {
  const paths = { up: '', down: '' }
  const step = 496 / CANDLES.length
  const y = (price: number) => 12 + (200 - price) * 1.3
  CANDLES.forEach(([open, high, low, close], i) => {
    const x = 12 + i * step
    const top = y(Math.max(open, close))
    const body = Math.max(2, y(Math.min(open, close)) - top)
    paths[close >= open ? 'up' : 'down'] +=
      `M${x} ${top}h7.4v${body}h-7.4zM${x + 3} ${y(high)}h1.4V${y(low)}h-1.4z`
  })
  return paths
}

/** Drawn 520 wide and 300 high. */
export const CANDLE_PATHS = candlePaths()

/** A board in miniature: enough of it to judge a palette by. */
export function BoardInMiniature() {
  const { t } = useTranslation()
  return (
    <div
      aria-hidden
      className="grid min-h-0 grid-cols-[minmax(0,1fr)_124px_172px] gap-2 font-sans select-none @max-[620px]/look:grid-cols-[minmax(0,1fr)_150px] [&>div]:overflow-hidden [&>div]:rounded-xl [&>div]:bg-card [&>div]:p-3"
    >
      <div className="relative min-w-0">
        <div className="flex items-baseline gap-2.5 font-display text-[27px] leading-none font-semibold tracking-[-0.05em]">
          47,399.9
          <span className="font-mono text-sm font-semibold tracking-normal text-up">
            +5.43%
          </span>
        </div>
        <svg
          viewBox="0 0 520 300"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-[calc(100%-54px)] w-full"
        >
          <path d={CANDLE_PATHS.up} className="fill-(--up)" />
          <path d={CANDLE_PATHS.down} className="fill-(--down)" />
        </svg>
      </div>
      <div className="flex flex-col gap-[5px] @max-[620px]/look:hidden">
        {BOOK_WIDTHS.map((width, i) => (
          <span
            key={i}
            className={cn(
              'h-[13px] shrink-0 rounded-[3px] opacity-80',
              i < 9 ? 'bg-(--down)' : 'bg-(--up)',
            )}
            style={{ width: `${width}%` }}
          />
        ))}
      </div>
      <div className="flex flex-col gap-[7px] text-[13px]">
        <span className="flex h-[34px] items-center rounded-[9px] bg-raised px-[11px] font-medium text-muted-foreground">
          {t('terminal.trade.amount')}
        </span>
        <span className="flex h-[58px] items-center rounded-[9px] bg-raised px-[11px] font-display text-[27px] leading-none font-semibold tracking-[-0.05em]">
          500
        </span>
        <span className="flex h-[34px] items-center justify-center truncate rounded-[9px] bg-primary px-2 font-semibold text-primary-foreground">
          {t('search.do.ask')}
        </span>
        <b className="mt-auto flex h-[46px] items-center justify-center rounded-[11px] bg-up-fill font-display text-[17px] leading-none font-semibold tracking-[-0.03em] text-money-ink">
          {t('terminal.trade.buyAsset', { asset: 'BTC' })}
        </b>
      </div>
    </div>
  )
}

/** The rise of the 23rd and what came right before it, for the small one. */
const SMALL_PLOT = CANDLES.slice(18, 40).reduce(
  (paths, [open, high, low, close], i) => {
    const x = 10 + i * 3.8
    const y = (price: number) => 12 + (200 - price) * 0.31
    const top = y(Math.max(open, close))
    const body = Math.max(1.4, y(Math.min(open, close)) - top)
    paths[close >= open ? 'up' : 'down'] +=
      `M${x} ${top}h2.6v${body}h-2.6zM${x + 0.9} ${y(high)}h.8V${y(low)}h-.8z`
    return paths
  },
  { up: '', down: '' },
)

/**
 * The same board the size of a stamp, for picking a theme from a row of them.
 * It wears whatever theme is on the element around it.
 */
export function BoardStamp({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 150 84"
      aria-hidden
      className={cn('block w-full', className)}
    >
      <rect width="150" height="84" className="fill-(--background)" />
      <rect
        x="5"
        y="5"
        width="94"
        height="74"
        rx="5"
        className="fill-(--card)"
      />
      <rect
        x="103"
        y="5"
        width="42"
        height="74"
        rx="5"
        className="fill-(--card)"
      />
      <path d={SMALL_PLOT.up} className="fill-(--up)" />
      <path d={SMALL_PLOT.down} className="fill-(--down)" />
      {[24, 17, 28, 20, 25].map((width, i) => (
        <rect
          key={i}
          x="109"
          y={13 + i * 7}
          width={width}
          height="3"
          rx="1.5"
          className="fill-(--raised)"
        />
      ))}
      <rect
        x="109"
        y="60"
        width="30"
        height="12"
        rx="4"
        className="fill-(--primary)"
      />
    </svg>
  )
}
