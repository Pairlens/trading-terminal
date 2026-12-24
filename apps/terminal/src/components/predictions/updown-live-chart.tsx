// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The price against the number it has to beat, as one shape.
 *
 * While the price is over the line the shape stands on it in green, and while
 * it is under the line it hangs from it in red, so who is winning and by how
 * much needs no reading. The box is the whole window, open to close: the empty
 * part on the right is the time that is left.
 *
 * Hand-rolled SVG because of the refresh rate: this gains a point a second for
 * the life of a window. The viewBox is a fixed 1000x200 stretched to fit, so
 * nothing has to measure the pane; anything with a shape of its own (the dot,
 * the label) is HTML placed over the box, or it would come out an ellipse.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { SeriesBounds, SpotPoint } from '@/lib/predictions/updown-focus'
import { clockTime } from '@/lib/dex/clock'
import {
  priceToY,
  seriesPath,
  spotText,
  targetShapes,
  windowTicks,
} from '@/lib/predictions/updown-focus'

/** The coordinate system the paths are built in. Stretched to fit by CSS. */
const VIEW_W = 1000
const VIEW_H = 200

export type UpDownLiveChartProps = {
  points: ReadonlyArray<SpotPoint>
  bounds: SeriesBounds | null
  /** The settlement reference. Always in frame. */
  reference: number | undefined
  /** False while the number is the terminal's own estimate. */
  referenceExact: boolean
  /** What the `≈` means, said where the mark is. */
  referenceNote: string
  fromMs: number
  toMs: number
  side: 'above' | 'below' | 'at' | 'unknown'
}

export function UpDownLiveChart({
  points,
  bounds,
  reference,
  referenceExact,
  referenceNote,
  fromMs,
  toMs,
  side,
}: UpDownLiveChartProps) {
  const { t } = useTranslation()

  const drawing = useMemo(() => {
    if (!bounds || points.length < 2) return null
    const last = points[points.length - 1]
    return {
      shapes:
        reference === undefined
          ? null
          : targetShapes(
              points,
              reference,
              bounds,
              fromMs,
              toMs,
              VIEW_W,
              VIEW_H,
            ),
      // Nothing to stand on or hang from yet: the price alone.
      line:
        reference === undefined
          ? seriesPath(points, bounds, fromMs, toMs, VIEW_W, VIEW_H)
          : '',
      target:
        reference === undefined
          ? null
          : (priceToY(reference, bounds, VIEW_H) / VIEW_H) * 100,
      tip: {
        x: Math.min(100, ((last.ts - fromMs) / (toMs - fromMs)) * 100),
        y: (priceToY(last.price, bounds, VIEW_H) / VIEW_H) * 100,
      },
    }
  }, [points, bounds, reference, fromMs, toMs])

  const ticks = useMemo(() => windowTicks(fromMs, toMs), [fromMs, toMs])
  const under = side === 'below'

  return (
    <div className="flex min-h-[132px] flex-1 flex-col">
      <div
        className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-well"
        {...(drawing
          ? {
              role: 'img',
              'aria-label': t('cryptoUpDown.focus.chartLabel', {
                time: clockTime(fromMs),
              }),
            }
          : {})}
      >
        <svg
          aria-hidden="true"
          className="absolute inset-0 size-full"
          preserveAspectRatio="none"
          strokeLinejoin="round"
          strokeWidth={2}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        >
          {drawing?.shapes?.above && (
            <path
              d={drawing.shapes.above}
              fill="var(--up)"
              stroke="var(--up)"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {drawing?.shapes?.below && (
            <path
              d={drawing.shapes.below}
              fill="var(--down)"
              stroke="var(--down)"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {drawing?.line && (
            <path
              d={drawing.line}
              fill="none"
              stroke="var(--quiet)"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {drawing && drawing.target !== null && reference !== undefined && (
          <>
            <span
              aria-hidden
              className="absolute inset-x-0 -mt-px h-0.5 bg-foreground"
              style={{ top: `${drawing.target}%` }}
            />
            {/* On the side the price is not on, so it never covers the shape. */}
            <span
              className="absolute right-2 flex h-6 items-center gap-1.5 rounded-[7px] bg-solid px-2 text-xs whitespace-nowrap text-solid-foreground transition-[top] duration-300"
              style={{
                top: under
                  ? `max(4px, calc(${drawing.target}% - 32px))`
                  : `min(calc(100% - 28px), calc(${drawing.target}% + 8px))`,
              }}
              title={referenceNote}
            >
              <span className="font-medium opacity-70">
                {t('cryptoUpDown.focus.toBeat')}
              </span>
              <span className="font-mono font-semibold tabular-nums">
                {referenceExact ? '' : '≈'}
                {spotText(reference)}
              </span>
            </span>
          </>
        )}

        {drawing && (
          <span
            aria-hidden
            className="absolute -mt-1.5 -ml-1.5 size-3 rounded-full bg-foreground"
            style={{ left: `${drawing.tip.x}%`, top: `${drawing.tip.y}%` }}
          >
            <span
              className={cn(
                'updown-pulse absolute inset-0 rounded-full',
                side === 'above'
                  ? 'bg-up'
                  : side === 'below'
                    ? 'bg-down'
                    : 'bg-foreground',
              )}
            />
          </span>
        )}

        {!drawing && (
          <span className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
            {t('cryptoUpDown.focus.chartWaiting')}
          </span>
        )}
      </div>

      <div className="mt-1.5 flex shrink-0 justify-between font-mono text-[11px] leading-none tabular-nums text-muted-foreground">
        {ticks.map((ts) => (
          <span key={ts}>{clockTime(ts)}</span>
        ))}
      </div>
    </div>
  )
}
