// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'
import { H, W, depthOf, pathOf, priceAt, waitingAt } from './depth-shape'
import type { PointerEvent } from 'react'
import type { Level } from './depth-shape'
import {
  formatSpread,
  formatSpreadPercent,
} from '@/components/terminal/orderbook-pane'
import { formatBookPrice, formatPredictionBookPrice } from '@/lib/format-price'

function formatSize(size: number): string {
  if (size >= 1_000_000) return `${(size / 1_000_000).toFixed(2)}M`
  if (size >= 1_000) return `${(size / 1_000).toFixed(2)}K`
  if (size >= 1) return size.toFixed(2)
  return size.toPrecision(3)
}

/**
 * How much waits on each side of the price.
 *
 * Two solid shapes and no axes: the totals under them say how tall each one is
 * and the three prices say how far they reach. Point anywhere to read the rest.
 */
export function DepthPicture({
  bids,
  asks,
  unit,
  prediction,
}: {
  bids: Array<Level>
  asks: Array<Level>
  /** What sizes are counted in, when it is something anybody reads. */
  unit: string | null
  prediction: boolean
}) {
  const { t, i18n } = useTranslation()
  const depth = useMemo(() => depthOf(bids, asks), [bids, asks])
  const shapes = useMemo(
    () => depth && { bid: pathOf(depth, 'bid'), ask: pathOf(depth, 'ask') },
    [depth],
  )
  /** Where the pointer is, 0 to 1 across. The book moves under it. */
  const [at, setAt] = useState<number | null>(null)

  if (!depth || !shapes) {
    return (
      <p className="grid h-full place-items-center px-4 text-center text-[12.5px] text-muted-foreground">
        {t('terminal.status.loadingDepth')}
      </p>
    )
  }

  const price = prediction ? formatPredictionBookPrice : formatBookPrice
  const size = (total: number) =>
    unit ? `${formatSize(total)} ${unit}` : formatSize(total)
  const spread = asks[0].price - bids[0].price
  const pointed = at === null ? null : priceAt(depth, at * W)
  const waiting = pointed === null ? null : waitingAt(depth, pointed)

  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width === 0) return
    setAt(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)))
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className="relative min-h-8 flex-1 cursor-crosshair overflow-hidden rounded-[8px]"
        onPointerMove={point}
        onPointerLeave={() => setAt(null)}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={t('terminal.orderbook.depthLabel')}
          className="absolute inset-0 size-full"
        >
          <path d={shapes.bid} className="fill-up" />
          <path d={shapes.ask} className="fill-down" />
        </svg>
        {at !== null && pointed !== null && (
          <>
            <span
              aria-hidden
              className="absolute inset-y-0 w-px bg-foreground"
              style={{ left: `${at * 100}%` }}
            />
            <span
              className={cn(
                'absolute top-0 flex h-7 items-center gap-2 rounded-chip bg-raised px-2.5 font-mono text-xs whitespace-nowrap tabular-nums',
                // On the side away from the edge, so it is never cut.
                at > 0.5 ? '-translate-x-full -ml-2' : 'ml-2',
              )}
              style={{ left: `${at * 100}%` }}
            >
              <span>{price(pointed)}</span>
              {waiting && (
                <span
                  className={cn(
                    'font-semibold',
                    waiting.side === 'bid' ? 'text-up' : 'text-down',
                  )}
                >
                  {size(waiting.total)}
                </span>
              )}
            </span>
          </>
        )}
      </div>

      <div className="mt-2 grid shrink-0 grid-cols-[1fr_auto_1fr] items-baseline gap-x-3 font-mono text-xs leading-[18px] whitespace-nowrap tabular-nums">
        <span className="font-semibold text-up">{size(depth.bidTotal)}</span>
        <span className="text-center">{price(depth.mid)}</span>
        <span className="text-right font-semibold text-down">
          {size(depth.askTotal)}
        </span>
        <span className="text-muted-foreground">
          {price(depth.mid - depth.reach)}
        </span>
        <span className="text-center font-sans text-muted-foreground">
          {t('terminal.orderbook.spread', {
            spread: formatSpread(spread, prediction),
          })}{' '}
          <span className="@max-[20rem]/pane:hidden">
            {formatSpreadPercent((spread / bids[0].price) * 100, i18n.language)}
          </span>
        </span>
        <span className="text-right text-muted-foreground">
          {price(depth.mid + depth.reach)}
        </span>
      </div>
    </div>
  )
}
