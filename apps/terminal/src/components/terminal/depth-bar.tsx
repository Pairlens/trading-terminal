// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { cn } from '@pairlens/ui'

import {
  intensityFromStep,
  magnitudeFillColor,
  magnitudeIntensityStep,
} from '@/components/terminal/magnitude-intensity'

/**
 * The bar behind a row of an order book: as long as the depth up to here, as
 * strong as this row's own amount.
 *
 * It is always as wide as the row and slides out from the left edge, instead
 * of getting wider. A book changes four times a second and the bar takes a
 * third of one to follow, so it is always on its way, forty of them at once: a
 * width would be laid out and painted again for every one of those frames,
 * where a shift is done by the graphics card alone. For the same reason its
 * strength changes at once, and in steps too small to see.
 */
export function DepthBar({
  side,
  share,
  amount,
  reference,
  className,
}: {
  side: 'bid' | 'ask'
  /** Depth up to this row, 0 to 1 of the deepest row on screen. */
  share: number
  amount: number
  reference: number
  /** Where the bar lies in its row, and how round it is. */
  className: string
}) {
  const strength = intensityFromStep(magnitudeIntensityStep(amount, reference))
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-y-px overflow-hidden',
        className,
      )}
    >
      <div
        className="size-full rounded-[inherit] transition-transform duration-300 ease-out"
        style={{
          transform: `translateX(${((share - 1) * 100).toFixed(2)}%)`,
          backgroundColor: magnitudeFillColor(
            side === 'bid' ? 'up' : 'down',
            strength,
          ),
        }}
      />
    </div>
  )
}

/**
 * The two sides of a book against each other, in one line. Slid for the same
 * reason as the bars of the rows.
 */
export function SidesBar({
  buyPct,
  gapPx,
  up,
  down,
}: {
  buyPct: number
  /** What stays open between the two. */
  gapPx: number
  /** The classes that paint each side: a line is thinner than a fill. */
  up: string
  down: string
}) {
  const half = gapPx / 2
  return (
    <>
      <div
        className={cn(
          'absolute inset-0 rounded-full transition-transform duration-300 motion-reduce:transition-none',
          up,
        )}
        style={{
          transform: `translateX(calc(${(buyPct - 100).toFixed(2)}% - ${half}px))`,
        }}
      />
      <div
        className={cn(
          'absolute inset-0 rounded-full transition-transform duration-300 motion-reduce:transition-none',
          down,
        )}
        style={{
          transform: `translateX(calc(${buyPct.toFixed(2)}% + ${half}px))`,
        }}
      />
    </>
  )
}
