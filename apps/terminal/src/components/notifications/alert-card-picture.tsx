// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The two alerts of the first shelf, on the candles they would have rung in. */
import { BellRing } from 'lucide-react'

import { MarketPicture } from '../builders/market-picture'
import type { SimpleAlertKind } from '@pairlens/notification-engine/simple-alerts'
import type { Layers, Plot } from '../builders/market-picture'
import { formatMove } from '@/lib/format-move'
import { HOURLY } from '@/lib/indicators/picture-candles'
import {
  ALERTS_UNTIL,
  LEVEL_PICTURE,
  MOVE_PICTURE,
} from '@/lib/notifications/picture-rings'
import { plainNumber } from '@/lib/workflows/step-text'

/** Bells closer than this are drawn as one, with how many they are. */
const BELL_ROOM = 34
/** Closer to the edge than this, a bell would be cut in half. */
const EDGE = 22

function Bell({
  x,
  y,
  n,
  count = 1,
}: {
  x: number
  y: number
  /** Which one it is, oldest first. */
  n: number
  count?: number
}) {
  return (
    <span
      className="picture-mark absolute flex h-6 -translate-1/2 items-center gap-1 rounded-[8px] bg-foreground px-1.5 text-xs leading-none font-semibold text-background tabular-nums"
      style={{ left: x, top: y, '--n': n } as React.CSSProperties}
    >
      <BellRing className="size-3.5" strokeWidth={2.25} />
      {count > 1 ? count : null}
    </span>
  )
}

function drawLevel(plot: Plot): Layers {
  const { price, rings } = LEVEL_PICTURE
  const y = Math.round(plot.y(price))
  const bells: Array<{ x: number; count: number }> = []
  for (const ring of rings) {
    if (ring <= plot.from) continue
    const last = bells.at(-1)
    if (last && plot.x(ring) - last.x < BELL_ROOM) last.count += 1
    else bells.push({ x: plot.x(ring), count: 1 })
  }
  return {
    under: (
      <rect
        width={plot.width}
        height={y}
        fill="color-mix(in oklab, var(--picture-hue) 9%, transparent)"
      />
    ),
    over: (
      <rect
        y={y - 1}
        width={plot.width}
        height={2}
        fill="var(--picture-hue)"
        shapeRendering="crispEdges"
      />
    ),
    marks: (
      <>
        <span
          className="absolute right-1.5 flex h-[22px] -translate-y-1/2 items-center rounded-[7px] bg-(--picture-hue) px-1.5 font-mono text-[11px] leading-none font-semibold text-ink"
          style={{ top: y }}
        >
          {plainNumber(price)}
        </span>
        {bells
          .filter((bell) => bell.x > EDGE)
          .map((bell, n) => (
            <Bell key={bell.x} x={bell.x} y={y} n={n} count={bell.count} />
          ))}
      </>
    ),
  }
}

function drawMove(plot: Plot): Layers {
  const { percent, moves } = MOVE_PICTURE
  const blocks = moves
    .filter((move) => plot.x(move.ring) > EDGE)
    .map((move) => {
      const base = plot.bars[move.from].close
      return {
        left: plot.x(move.from),
        right: plot.x(move.ring),
        top: Math.round(plot.y(base * (1 + percent / 100))),
        bottom: Math.round(plot.y(base)),
      }
    })
  return {
    under: blocks.map(({ left, right, top, bottom }) => (
      <rect
        key={right}
        x={left}
        y={top}
        width={right - left}
        height={bottom - top}
        rx={5}
        fill="color-mix(in oklab, var(--picture-hue) 22%, transparent)"
      />
    )),
    marks: blocks.map(({ left, right, top }, n) => (
      <span key={right}>
        <b
          className="absolute rounded-[7px] bg-(--picture-hue) px-[7px] py-[5px] font-mono text-[11px] leading-none font-semibold text-ink"
          style={{ left: Math.max(6, left) + 6, top: top + 6 }}
        >
          {formatMove(percent, 0)}
        </b>
        <Bell x={right} y={top} n={n} />
      </span>
    )),
  }
}

export function AlertCardPicture({ kind }: { kind: SimpleAlertKind }) {
  const level = kind === 'price-level'
  return (
    <MarketPicture
      candles={HOURLY}
      until={ALERTS_UNTIL}
      hue="var(--section-notifications)"
      taken={level ? LEVEL_PICTURE.price : undefined}
      draw={level ? drawLevel : drawMove}
      className="aspect-[4] max-h-[26vh] min-h-[150px]"
    />
  )
}
