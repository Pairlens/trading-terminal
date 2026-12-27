// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the panels that read a market share: the answer in one line, what it
 * means under it, and the small choices.
 *
 * They all say the answer first and in words, because the drawing below only
 * helps somebody who already knows what it is about.
 */
import { useTranslation } from 'react-i18next'
import { memo, useCallback, useRef, useState } from 'react'

import { usePanePair } from '@pairlens/plugin-sdk'
import { isTokenAddress } from '@pairlens/shared/market-ref'
import { cn } from '@pairlens/ui/lib/utils'
import type { Candle } from '@pairlens/shared/types'
import type { ComponentProps, ReactNode } from 'react'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { PaneCredentialsRequired } from '@/components/layout/pane-credentials-required'
import { PaneDataUnavailable } from '@/components/layout/pane-data-unavailable'
import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import { PaneNotice } from '@/components/panes/pane-notice'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'
import { useMarketCredentialGate } from '@/hooks/use-market-credential-gate'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { tokenTicker } from '@/lib/dex/token-label'
import { formatBookPrice, formatTokenPrice } from '@/lib/format-price'
import { isNftPairKey, splitPairAssets } from '@/lib/pairs'
import { usePairUnavailable } from '@/stores/pair-availability-store'
import { useDisplayTokenByAddress } from '@/stores/token-directory-store'
import './market-read.css'

export type OnPair = { market: string; pairKey: string }

/**
 * The pair a panel is about, once there is one it can read.
 *
 * An outcome trades between 0 and 100 cents and then ends, and a collection
 * has a floor and no trades to speak of: averages, seasons and stops say
 * nothing about either, so the panel says that instead of drawing them.
 */
export function ForPair({ children }: { children: (on: OnPair) => ReactNode }) {
  const active = usePanePair()
  if (!active) return <PanePairPicker />
  return (
    <Readable
      key={`${active.market} ${active.pairKey}`}
      market={active.market}
      pairKey={active.pairKey}
    >
      {children}
    </Readable>
  )
}

function Readable({
  market,
  pairKey,
  children,
}: OnPair & { children: (on: OnPair) => ReactNode }) {
  const { t } = useTranslation()
  const unavailable = usePairUnavailable(market, pairKey)
  const gate = useMarketCredentialGate(market)
  const isPrediction = useIsPredictionPair(pairKey, market)

  if (isPrediction || isNftPairKey(pairKey)) {
    return (
      <PaneNotice
        body={t('marketRead.otherKind.body')}
        title={t('marketRead.otherKind.title')}
      />
    )
  }
  if (gate.state !== 'ok') {
    return (
      <PaneCredentialsRequired
        compact
        market={market}
        state={gate.state}
        venueLabel={gate.venueLabel}
      />
    )
  }
  if (unavailable) {
    return <PaneDataUnavailable compact market={market} pairKey={pairKey} />
  }
  return children({ market, pairKey })
}

/** What the traded thing is called: BTC, AAPL, or the token's own ticker. */
export function useCoinName(market: string, pairKey: string): string {
  const { base } = splitPairAssets(pairKey)
  const token = useDisplayTokenByAddress(
    isTokenAddress(base) ? base : undefined,
    market,
  )
  return tokenTicker(base, token).label
}

/** A price as the pair writes it: 49,412.10, or 0.0₅1234 for a token. */
export function readPrice(price: number): string {
  return price >= 0.01 ? formatBookPrice(price) : formatTokenPrice(price)
}

/** A price somebody chose, or a rough one: five digits say it all. */
export function readLevel(price: number): string {
  return price >= 0.01
    ? price.toLocaleString('en-US', { maximumSignificantDigits: 5 })
    : formatTokenPrice(price)
}

/** The panel's body. The column around it is the inset, so it has none. */
export function Body({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'no-scrollbar flex h-full min-h-0 flex-col overflow-y-auto',
        className,
      )}
      {...props}
    />
  )
}

/** The answer. */
export function Lead({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      className={cn(
        'shrink-0 font-display text-[30px] leading-[1.05] font-semibold tracking-[-0.045em] tabular-nums',
        className,
      )}
      {...props}
    />
  )
}

/** The rest of the sentence. */
export function Say({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      className={cn(
        'mt-1 shrink-0 text-[12.5px] leading-normal text-pretty text-muted-foreground [&_b]:font-medium [&_b]:text-foreground',
        className,
      )}
      {...props}
    />
  )
}

/** Where the numbers come from, and what they do not say. */
export function Foot({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      className={cn(
        'mt-2.5 shrink-0 text-[11.5px] leading-[1.45] text-pretty text-muted-foreground',
        className,
      )}
      {...props}
    />
  )
}

/** A word in a sentence that can be another word. */
export function WordButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      className={cn(
        'inline-flex h-[22px] cursor-pointer items-center gap-0.5 rounded-[7px] bg-raised px-1.5 align-[-1px] text-[12.5px] leading-none font-semibold text-foreground tabular-nums transition-transform focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden active:translate-y-px',
        className,
      )}
      type="button"
      {...props}
    />
  )
}

export function Choices<TValue extends string | number>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string
  options: ReadonlyArray<{ value: TValue; label: string }>
  value: TValue
  onChange: (value: TValue) => void
  className?: string
}) {
  return (
    <div
      aria-label={label}
      className={cn('-ml-0.5 flex shrink-0 flex-wrap gap-0.5', className)}
      role="group"
    >
      {options.map((option) => (
        <button
          aria-pressed={option.value === value}
          className={cn(PICK, option.value === value && PICK_ON)}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** The panel with its numbers taken out. */
export function Waiting({ rows = 5 }: { rows?: number }) {
  const { t } = useTranslation()
  return (
    <div aria-busy className="flex h-full min-h-0 flex-col overflow-hidden">
      <SkeletonStatus label={t('common.loading')} />
      <Shimmer className="h-7 w-40 shrink-0" />
      <Shimmer className="mt-2.5 h-3 w-56 max-w-full shrink-0" delayIndex={1} />
      <div className="mt-5 grid gap-2.5">
        {Array.from({ length: rows }, (_, row) => (
          <Shimmer className="h-6 w-full" delayIndex={row + 2} key={row} />
        ))}
      </div>
    </div>
  )
}

/** Something to say that is not a number. */
export function Nothing({
  title,
  body,
  children,
}: {
  title: string
  body?: string
  children?: ReactNode
}) {
  return (
    <PaneNotice body={body} title={title}>
      {children}
    </PaneNotice>
  )
}

export type Point = readonly [x: number, y: number]

/** Points in percent of the drawing, as an SVG path. */
export function pathOf(points: ReadonlyArray<Point>): string {
  return points
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`)
    .join('')
}

/**
 * A drawing measured in percent, both ways: it stretches with the panel and
 * nobody has to watch its size. Words and round things go over it as HTML,
 * placed with the same percents, because these pixels are not square.
 */
export function Plot({
  label,
  className,
  children,
}: {
  /** None for a drawing that only repeats the words beside it. */
  label?: string
  className?: string
  children: ReactNode
}) {
  return (
    <svg
      aria-label={label}
      className={cn(
        'absolute inset-0 size-full overflow-visible [&_path]:[vector-effect:non-scaling-stroke]',
        className,
      )}
      preserveAspectRatio="none"
      role={label ? 'img' : undefined}
      viewBox="0 0 100 100"
    >
      {children}
    </svg>
  )
}

/** Where a value stands between two others, 0 at the top and 100 below. */
export function useScale(
  low: number,
  high: number,
  pad = 6,
): (value: number) => number {
  return useCallback(
    (value) => {
      if (!(high > low)) return 50
      return pad + ((high - value) / (high - low)) * (100 - 2 * pad)
    },
    [high, low, pad],
  )
}

/**
 * Candles for a `Plot`, `slots` of them across: more slots than candles leaves
 * room on the right.
 */
export const PlotCandles = memo(function PlotCandles({
  candles,
  y,
  slots = candles.length,
}: {
  candles: ReadonlyArray<Candle>
  y: (price: number) => number
  slots?: number
}) {
  const step = 100 / Math.max(1, slots)
  const shapes = { up: { body: '', wick: '' }, down: { body: '', wick: '' } }
  candles.forEach(({ open, close, high, low }, i) => {
    const x = (i + 0.5) * step
    const half = step * 0.33
    const top = y(Math.max(open, close))
    // A candle that went nowhere is still a line.
    const bottom = Math.max(top + 0.8, y(Math.min(open, close)))
    const shape = shapes[close >= open ? 'up' : 'down']
    shape.body += `M${x - half} ${top}H${x + half}V${bottom}H${x - half}z`
    shape.wick += `M${x} ${y(high)}V${y(low)}`
  })
  return (
    <>
      <path className="fill-up" d={shapes.up.body} />
      <path className="stroke-up" d={shapes.up.wick} fill="none" />
      <path className="fill-down" d={shapes.down.body} />
      <path className="stroke-down" d={shapes.down.wick} fill="none" />
    </>
  )
})

/** How tall something is, for a drawing that places things in pixels. */
export function useHeight(): [
  ref: (element: HTMLElement | null) => void,
  height: number,
] {
  const [height, setHeight] = useState(0)
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((element: HTMLElement | null) => {
    observer.current?.disconnect()
    if (!element) return
    const measure = () => setHeight(element.clientHeight)
    measure()
    observer.current = new ResizeObserver(measure)
    observer.current.observe(element)
  }, [])
  return [ref, height]
}
