// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the names on the chart say: one number per indicator, at the candle
 * under the pointer, or at the newest one.
 *
 * It listens to the engine rather than to React. A pointer crossing the chart
 * moves these numbers sixty times a second, and the only thing that may render
 * for it is the row of names.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type {
  ChartEvent,
  FastFinancialChartRef,
  IndicatorValuePoint,
} from '@pairlens/fast-financial-charts/types'

import { mainValue } from '@/lib/indicators/indicator-look'

type Listener = (event: ChartEvent) => void

export type ChartEvents = {
  emit: Listener
  subscribe: (listener: Listener) => () => void
}

/** The engine's events, for whoever is drawn on top of the chart. */
export function useChartEvents(): ChartEvents {
  const listeners = useRef(new Set<Listener>())
  return useMemo(
    () => ({
      emit: (event) => {
        for (const listener of listeners.current) listener(event)
      },
      subscribe: (listener) => {
        listeners.current.add(listener)
        return () => {
          listeners.current.delete(listener)
        }
      },
    }),
    [],
  )
}

/** The point at a candle, or the one before it when that candle has none. */
function pointAt(
  points: ReadonlyArray<IndicatorValuePoint>,
  ts: number | null,
): IndicatorValuePoint | null {
  if (points.length === 0) return null
  if (ts === null) return points[points.length - 1]
  let low = 0
  let high = points.length - 1
  let found: IndicatorValuePoint | null = null
  while (low <= high) {
    const middle = (low + high) >> 1
    if (points[middle].ts <= ts) {
      found = points[middle]
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  return found
}

const NOTHING: ReadonlyMap<string, number | null> = new Map()

export function useChartReadings(
  chartRef: RefObject<FastFinancialChartRef | null>,
  events: ChartEvents,
): ReadonlyMap<string, number | null> {
  const [readings, setReadings] = useState(NOTHING)
  const hovered = useRef<number | null>(null)
  const frame = useRef(0)

  const read = useCallback(() => {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const snapshot = chartRef.current?.getSnapshot({
        includeSeries: false,
        includeIndicatorValues: true,
      })
      if (!snapshot || !('indicatorResults' in snapshot)) return
      const next = new Map<string, number | null>()
      for (const result of snapshot.indicatorResults) {
        next.set(
          result.indicator.id,
          mainValue(pointAt(result.values, hovered.current)),
        )
      }
      setReadings((prev) =>
        prev.size === next.size &&
        [...next].every(([id, value]) => prev.get(id) === value)
          ? prev
          : next,
      )
    })
  }, [chartRef])

  useEffect(() => {
    read()
    const stop = events.subscribe((event) => {
      if (event.type === 'hover' || event.type === 'hudUpdate') {
        const ts = event.payload.hoveredBar?.ts ?? null
        if (ts === hovered.current) return
        hovered.current = ts
        read()
      } else if (
        event.type === 'indicatorComputeComplete' ||
        event.type === 'indicatorsChange'
      ) {
        read()
      }
    })
    return () => {
      stop()
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [events, read])

  return readings
}
