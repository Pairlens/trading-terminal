// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One market in a list of all of them: its coin, its name, its price, and a
 * bar that is as long as the day was wild.
 *
 * The bar replaces the sparkline of `MarketRow` here. A list of nine hundred
 * pairs cannot ask for nine hundred sets of candles, and a finger that flicks
 * through it reads lengths, not lines.
 */
import { memo } from 'react'

import { cn } from '@pairlens/ui'
import { useLiveRowQuote } from '../lib/live-row-quote'
import { swingWidth } from '../lib/swing-scale'
import { PRESS } from './press'
import type { ReactNode } from 'react'
import type { RowQuote } from '../lib/live-row-quote'
import { formatMove, moveClass, moveTone } from '@/lib/format-move'

/** How tall a row is, for a list that only draws what is on screen. */
export const SWING_ROW_HEIGHT = 60

const BAR =
  'relative block h-[30px] w-[118px] shrink-0 overflow-hidden rounded-[9px] bg-card font-mono text-[15px] leading-[30px] font-medium tabular-nums max-[359px]:w-[92px]'

export const SwingRow = memo(function SwingRow({
  coin,
  title,
  under,
  bar,
  on = false,
  onPress,
}: {
  coin: ReactNode
  title: ReactNode
  under: ReactNode
  bar: ReactNode
  /** The market on the chart. */
  on?: boolean
  onPress: () => void
}) {
  return (
    <button
      aria-current={on || undefined}
      className={cn(
        'pl-press-row -mx-2.5 flex h-[60px] w-[calc(100%+20px)] items-center gap-3 rounded-board px-2.5 text-left',
        on && 'bg-well',
      )}
      onClick={onPress}
      type="button"
      {...PRESS}
    >
      <span className="flex shrink-0">{coin}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-[17px] leading-tight font-semibold tracking-[-0.03em]">
          {title}
        </span>
        <span className="mt-0.5 flex min-w-0 items-baseline gap-2 text-sm text-quiet">
          {under}
        </span>
      </span>
      {bar}
    </button>
  )
})

/** The day's move: the longer the bar, the further it went. */
export const MoveBar = memo(function MoveBar({
  change,
  scale,
}: {
  change: number | null | undefined
  /** The move that fills the bar, from `swingScale`. */
  scale: number
}) {
  if (change == null || !Number.isFinite(change)) {
    return <span className={cn(BAR, 'pr-2.5 text-right text-quiet')}>--</span>
  }
  const tone = moveTone(change)
  return (
    <span className={BAR}>
      <i
        aria-hidden
        className={cn(
          'absolute inset-y-0 right-0 rounded-[9px] opacity-25 transition-[width] duration-500 ease-settle motion-reduce:transition-none',
          tone === 'up' && 'bg-up-fill',
          tone === 'down' && 'bg-down-fill',
        )}
        style={{ width: `${swingWidth(change, scale).toFixed(1)}%` }}
      />
      <span
        className={cn(
          'absolute inset-y-0 right-2.5 whitespace-nowrap',
          moveClass(change),
        )}
      >
        {formatMove(change)}
      </span>
    </span>
  )
})

/** The bar of the pair on the chart. A leaf of its own: only it ticks. */
export function LiveMoveBar({
  market,
  pair,
  quote,
  scale,
}: {
  market: string
  pair: string
  quote: RowQuote | null | undefined
  scale: number
}) {
  const live = useLiveRowQuote(market, pair, quote)
  return <MoveBar change={live?.change24h} scale={scale} />
}

/** And its price. */
export function LivePrice({
  market,
  pair,
  quote,
  format,
}: {
  market: string
  pair: string
  quote: RowQuote | null | undefined
  format: (price: number) => string
}) {
  const live = useLiveRowQuote(market, pair, quote)
  return <>{live ? format(live.price) : '--'}</>
}

/** How far a token is up its launchpad's curve. */
export function CurveBar({
  progress,
  rebuilt,
}: {
  progress: number | null
  /** Worked out from the price rather than published: it gets a tilde. */
  rebuilt: boolean
}) {
  return (
    <span className={BAR}>
      {progress === null ? null : (
        <i
          aria-hidden
          className="absolute inset-y-0 left-0 rounded-[9px] bg-asset-memecoin transition-[width] duration-500 ease-settle motion-reduce:transition-none"
          style={{ width: `${Math.max(3, progress * 100).toFixed(1)}%` }}
        />
      )}
      <span
        className={cn(
          'absolute inset-y-0 left-2.5',
          progress === null
            ? 'text-quiet'
            : progress > 0.45
              ? 'text-ink'
              : 'right-2.5 left-auto text-foreground',
        )}
      >
        {progress === null
          ? '--'
          : `${rebuilt ? '~' : ''}${Math.round(progress * 100)}%`}
      </span>
    </span>
  )
}

/** Buys against sells, sharing one bar. */
export function FlowBar({
  buys,
  sells,
  format,
}: {
  buys: number
  sells: number
  format: (count: number) => string
}) {
  const total = buys + sells
  if (total === 0) {
    return <span className={cn(BAR, 'pr-2.5 text-right text-quiet')}>--</span>
  }
  const share = Math.min(80, Math.max(20, (buys / total) * 100))
  return (
    <span className={cn(BAR, 'flex gap-0.5 bg-transparent')}>
      <span
        className="rounded-[9px] bg-up-fill/25 transition-[flex-basis] duration-500 ease-settle motion-reduce:transition-none"
        style={{ flex: `0 1 ${share.toFixed(1)}%` }}
      />
      <span className="flex-1 rounded-[9px] bg-down-fill/25" />
      <span className="absolute inset-y-0 left-2.5 text-[13.5px] leading-[30px] text-up">
        {format(buys)}
      </span>
      <span className="absolute inset-y-0 right-2.5 text-[13.5px] leading-[30px] text-down">
        {format(sells)}
      </span>
    </span>
  )
}
