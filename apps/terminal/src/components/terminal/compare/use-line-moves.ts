// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How far every compared line has moved, kept up to date by the chart itself:
 * when it is scrolled, when a candle moves and, for the names on it, when the
 * pointer does. Only who draws these numbers renders for them.
 */
import { useEffect, useState } from 'react'
import { beat } from '@pairlens/market-engine/beat'
import type { RefObject } from 'react'
import type { Chart } from '@pairlens/fast-financial-charts/types'

import type { ComparedLine } from './use-compared-lines'
import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import type { LineMove, TimeSpan } from '@/lib/compare/compare-moves'
import { moveOnScreen, spanOnScreen } from '@/lib/compare/compare-moves'

export type LineMoves = {
  /** By series. A line without candles in view has none. */
  moves: ReadonlyMap<string, LineMove>
  span: TimeSpan | null
}

const NOTHING: LineMoves = { moves: new Map(), span: null }

const isSame = (a: LineMoves, b: LineMoves) =>
  a.span?.from === b.span?.from &&
  a.span?.to === b.span?.to &&
  a.moves.size === b.moves.size &&
  [...b.moves].every(([id, move]) => {
    const before = a.moves.get(id)
    return before?.close === move.close && before.base === move.base
  })

export function useLineMoves({
  chartRef,
  events,
  lines,
  underPointer = false,
}: {
  chartRef: RefObject<Chart | null>
  events: ChartEvents
  lines: ReadonlyArray<ComparedLine>
  /** What they had moved by the candle under the pointer. */
  underPointer?: boolean
}): LineMoves {
  const [read, setRead] = useState(NOTHING)

  useEffect(() => {
    if (lines.length === 0) {
      setRead(NOTHING)
      return
    }
    let frame = 0
    let hovered: number | null = null
    let stopWaiting: (() => void) | null = null

    const look = () => {
      const chart = chartRef.current
      if (!chart) return
      const span = spanOnScreen(
        chart.data(),
        chart.getSnapshot({ includeSeries: false }).viewport,
      )
      const moves = new Map<string, LineMove>()
      if (span) {
        for (const { id, kind } of lines) {
          const bars = chart.data(kind === 'main' ? undefined : id)
          const move = moveOnScreen(bars, span, hovered)
          if (move) moves.set(id, move)
        }
      }
      const next = { moves, span }
      setRead((prev) => (isSame(prev, next) ? prev : next))
    }
    // A hand that moves is followed at once.
    const now = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0
        look()
      })
    }
    // Prices come on the beat everything else in the terminal is on.
    const soon = () => {
      stopWaiting ??= beat.at(performance.now(), () => {
        stopWaiting = null
        look()
      })
    }

    now()
    const stop = events.subscribe((event) => {
      if (event.type === 'visibleTimeRangeChange') now()
      else if (event.type === 'stateChange') {
        if (event.payload.reason === 'data') soon()
      } else if (
        underPointer &&
        (event.type === 'hover' || event.type === 'hudUpdate')
      ) {
        const ts = event.payload.hoveredBar?.ts ?? null
        if (ts === hovered) return
        hovered = ts
        now()
      }
    })
    return () => {
      stop()
      cancelAnimationFrame(frame)
      stopWaiting?.()
    }
  }, [chartRef, events, lines, underPointer])

  return read
}
