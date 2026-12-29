// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The drawings on a chart, from the chart itself: whoever moves one, and
 * wherever they do it, everybody who shows it hears of it here.
 */
import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type {
  Chart,
  DrawingObject,
} from '@pairlens/fast-financial-charts/types'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'

export type DrawingsNow = {
  /** From the back to the front. */
  drawings: ReadonlyArray<DrawingObject>
  selectedId: string | null
}

const readNow = (chart: Chart | null): DrawingsNow => {
  const snapshot = chart?.getSnapshot({ includeSeries: false })
  return {
    drawings: snapshot?.drawings ?? [],
    selectedId: snapshot?.selectedDrawingId ?? null,
  }
}

export function useDrawings(
  chartRef: RefObject<Chart | null>,
  events: ChartEvents,
): DrawingsNow {
  const [now, setNow] = useState<DrawingsNow>(() => readNow(chartRef.current))

  useEffect(() => {
    // Whatever happened between the first render and now.
    setNow(readNow(chartRef.current))
    return events.subscribe((event) => {
      if (event.type === 'drawingsChange') {
        const { drawings } = event.payload
        setNow((was) => ({ ...was, drawings }))
      } else if (event.type === 'selectionChange') {
        const selectedId = event.payload.drawingId
        setNow((was) =>
          was.selectedId === selectedId ? was : { ...was, selectedId },
        )
      }
    })
  }, [chartRef, events])

  return now
}

/** Only how many there are, for a number on a button. */
export function useDrawingCount(
  chartRef: RefObject<Chart | null>,
  events: ChartEvents,
): number {
  const [count, setCount] = useState(
    () => readNow(chartRef.current).drawings.length,
  )
  useEffect(() => {
    setCount(readNow(chartRef.current).drawings.length)
    return events.subscribe((event) => {
      if (event.type === 'drawingsChange') {
        setCount(event.payload.drawings.length)
      }
    })
  }, [chartRef, events])
  return count
}
