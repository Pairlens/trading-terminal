// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The bust with the dark glasses, cut out, so it stands on any colour. Behind
 * each lens waits a small terminal that `lib/motion/walk-in` lights up when it
 * is time to walk in.
 */
import { useId } from 'react'

import { cn } from '@pairlens/ui/lib/utils'

import lookUrl from './bust-look.webp'
import type { CSSProperties } from 'react'

import { BUST_SIZE, LENSES, LENS_TILT, lensMiddle } from '@/lib/motion/lenses'

export function Bust({
  className,
  style,
}: {
  className?: string
  style?: CSSProperties
}) {
  return (
    <div
      data-bust=""
      aria-hidden
      className={cn('pointer-events-none absolute select-none', className)}
      style={style}
    >
      <img
        src={lookUrl}
        alt=""
        width={BUST_SIZE}
        height={BUST_SIZE}
        draggable={false}
        className="block h-auto w-full max-w-none"
      />
      <SmallTerminals />
    </div>
  )
}

/** Three columns of panels, as wide as the lens they are seen through. */
const COLUMNS: Array<[x: number, width: number, split: number]> = [
  [-0.48, 0.2, 0.62],
  [-0.26, 0.5, 0.74],
  [0.26, 0.22, 0.4],
]

function SmallTerminals() {
  const id = useId()
  const tilt = (LENS_TILT * 180) / Math.PI
  return (
    <svg
      data-lenses=""
      viewBox={`0 0 ${BUST_SIZE} ${BUST_SIZE}`}
      className="absolute inset-0 size-full opacity-0"
    >
      {LENSES.map((lens, side) => {
        const [x, y] = lensMiddle(lens)
        const width = 150
        const height = 110
        return (
          <g key={side}>
            <clipPath id={`${id}lens${side}`}>
              <polygon
                points={lens.map((point) => point.join(',')).join(' ')}
              />
            </clipPath>
            <g clipPath={`url(#${id}lens${side})`}>
              <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
                <rect
                  x={-width}
                  y={-height}
                  width={width * 2}
                  height={height * 2}
                  fill="var(--background)"
                />
                {COLUMNS.map(([left, share, split]) => (
                  <g key={left} fill="var(--card)">
                    <rect
                      x={left * width}
                      y={height * -0.42}
                      width={share * width - 3}
                      height={height * 0.84 * split - 1.5}
                      rx={2}
                    />
                    <rect
                      x={left * width}
                      y={height * (-0.42 + 0.84 * split) + 1.5}
                      width={share * width - 3}
                      height={height * 0.84 * (1 - split)}
                      rx={2}
                    />
                  </g>
                ))}
              </g>
            </g>
          </g>
        )
      })}
    </svg>
  )
}
