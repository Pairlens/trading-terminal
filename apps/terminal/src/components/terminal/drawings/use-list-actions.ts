// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What the list of drawings does to the chart, on the computer and the phone. */
import { useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { RefObject } from 'react'
import type {
  Chart,
  ChartCommand,
  DrawingObject,
  DrawingPlace,
  DrawingStep,
} from '@pairlens/fast-financial-charts/types'

import { track } from '@/lib/analytics-events'
import { pointsOf } from '@/lib/drawings/points'
import { layersFrom } from '@/lib/drawings/rows'
import { toast } from '@/lib/messages'

/** How much of the window is left of a drawing that is brought into view. */
const SHARE_BEFORE = 0.35

export type ListActions = {
  select: (id: string) => void
  /** As if the pointer was on it, on the chart. */
  light: (id: string | null) => void
  change: (id: string, patch: Partial<DrawingObject>) => void
  remove: (id: string) => void
  step: (id: string, to: DrawingStep) => void
  /** The order it would be. Null goes back to the one it is. */
  look: (rows: ReadonlyArray<string> | null) => void
  arrange: (rows: ReadonlyArray<string>) => void
  /** All of them at once, so that one undo brings all of them back. */
  showAll: (isShown: boolean) => void
  clear: () => void
}

/** Where a drawing begins, in time. A horizontal line has no such place. */
const startOf = (drawing: DrawingObject): number | null => {
  if (drawing.type === 'vline') return drawing.ts
  const points = pointsOf(drawing)
  return points.length > 0 ? Math.min(...points.map(({ ts }) => ts)) : null
}

/** A drawing from last week is picked in the list: the chart goes there. */
const bringIntoView = (chart: Chart, drawing: DrawingObject) => {
  const answer = chart.executeCommand({
    type: 'getDrawingPlace',
    payload: { id: drawing.id },
  })
  const box = (answer.result as DrawingPlace | null | undefined)?.box
  const start = startOf(drawing)
  if (box || start === null) return
  const bars = chart.data()
  if (bars.length === 0) return
  const { viewport } = chart.getSnapshot({ includeSeries: false })
  const width = viewport.endIndex - viewport.startIndex
  const after = bars.findIndex(({ ts }) => ts >= start)
  const at = after === -1 ? bars.length - 1 : after
  const startIndex = Math.max(0, at - width * SHARE_BEFORE)
  chart.executeCommand({
    type: 'setViewport',
    payload: { startIndex, endIndex: startIndex + width },
  })
}

export function useListActions(
  chartRef: RefObject<Chart | null>,
  drawings: ReadonlyArray<DrawingObject>,
): ListActions {
  const { t } = useTranslation()
  const live = useRef({ drawings, t })
  live.current = { drawings, t }

  return useMemo(() => {
    const run = (command: ChartCommand) =>
      chartRef.current?.executeCommand(command)

    return {
      select: (id) => {
        const chart = chartRef.current
        const drawing = live.current.drawings.find((one) => one.id === id)
        if (!chart || !drawing) return
        run({ type: 'selectDrawing', payload: { id } })
        if (drawing.visible) bringIntoView(chart, drawing)
      },
      light: (id) => run({ type: 'highlightDrawing', payload: { id } }),
      change: (id, patch) =>
        run({ type: 'updateDrawing', payload: { id, patch } }),
      remove: (id) => run({ type: 'removeDrawing', payload: { id } }),
      step: (id, to) => run({ type: 'stepDrawing', payload: { id, to } }),
      look: (rows) =>
        run({
          type: 'previewArrangement',
          payload: rows && layersFrom(rows),
        }),
      arrange: (rows) => {
        run({ type: 'arrangeDrawings', payload: layersFrom(rows) })
        track('drawings_arranged')
      },
      showAll: (visible) =>
        run({
          type: 'setDrawings',
          payload: {
            drawings: live.current.drawings.map((one) => ({ ...one, visible })),
          },
        }),
      clear: () => {
        const cleared = live.current.drawings
        if (cleared.length === 0) return
        run({ type: 'clearDrawings', payload: {} })
        toast.info(live.current.t('chart.drawing.list.cleared'), {
          action: {
            label: live.current.t('messages.undo'),
            // What was drawn since then stays, in front of the others.
            onClick: () => {
              const chart = chartRef.current
              if (!chart) return
              const { drawings: since } = chart.getSnapshot({
                includeSeries: false,
              })
              const known = new Set(cleared.map(({ id }) => id))
              chart.executeCommand({
                type: 'setDrawings',
                payload: {
                  drawings: [
                    ...cleared,
                    ...since.filter(({ id }) => !known.has(id)),
                  ],
                },
              })
            },
          },
        })
      },
    }
  }, [chartRef])
}
