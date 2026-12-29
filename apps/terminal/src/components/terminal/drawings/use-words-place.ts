// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Puts an element where the chart has the words of a drawing, in their size
 * and their colour, and keeps the chart from painting them meanwhile.
 */
import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import type { Chart, DrawingPlace } from '@pairlens/fast-financial-charts/types'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'

function follow(box: HTMLElement | null, place: DrawingPlace | null) {
  if (!box) return
  const at = place?.words
  box.style.visibility = at ? '' : 'hidden'
  if (!at) return
  box.dataset.align = at.align
  box.style.left = `${at.align === 'left' ? at.x : at.align === 'right' ? at.x + at.width : at.x + at.width / 2}px`
  box.style.top = `${at.y + at.height / 2}px`
  box.style.fontSize = `${at.fontSize}px`
  box.style.color = at.color
  box.style.backgroundColor = at.background
}

export function useWordsPlace(
  chartRef: RefObject<Chart | null>,
  events: ChartEvents,
  id: string,
  boxRef: RefObject<HTMLElement | null>,
): void {
  useLayoutEffect(() => {
    const chart = chartRef.current
    chart?.executeCommand({ type: 'writeInDrawing', payload: { id } })
    const answer = chart?.executeCommand({
      type: 'getDrawingPlace',
      payload: { id },
    })
    follow(
      boxRef.current,
      (answer?.result as DrawingPlace | null | undefined) ?? null,
    )
    const stop = events.subscribe((event) => {
      if (event.type === 'drawingPlaceChange' && event.payload) {
        if (event.payload.drawingId === id) {
          follow(boxRef.current, event.payload)
        }
      }
    })
    return () => {
      stop()
      chart?.executeCommand({ type: 'writeInDrawing', payload: { id: null } })
    }
  }, [boxRef, chartRef, events, id])
}
