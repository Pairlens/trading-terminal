// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What stands on the chart while somebody draws: the words at the pointer, the
 * bar beside the drawing that is selected, and the field its words are typed
 * in. Only one of the three at a time.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { PlacingChip } from './placing-chip'
import { StyleBar } from './style-bar'
import { useDrawings } from './use-drawings'
import { useFillTicket } from './use-fill-ticket'
import { useLineBell } from './use-line-bell'
import { WordsField } from './words-field'
import type {
  Chart,
  DrawingObject,
  DrawingToolType,
} from '@pairlens/fast-financial-charts/types'
import type { RefObject } from 'react'
import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { drawingHue } from '@/lib/drawing-look'

export function DrawingLayer({
  chartRef,
  events,
  pairKey,
  formatPrice,
}: {
  chartRef: RefObject<Chart | null>
  events: ChartEvents
  pairKey: string
  formatPrice: (value: number) => string
}) {
  const { activeTool, drawingToolMode, drawingStyleDefaults } = useChartConfig()
  const { runCommand, updateDrawingStyleDefault } = useChartActions()
  const { drawings, selectedId } = useDrawings(chartRef, events)
  const bellOf = useLineBell(pairKey)
  const layerRef = useRef<HTMLDivElement>(null)
  const fillTicketOf = useFillTicket(chartRef, layerRef, pairKey)
  const [writing, setWriting] = useState<{ id: string; isNew: boolean } | null>(
    null,
  )

  useEffect(
    () =>
      events.subscribe((event) => {
        if (event.type === 'drawingWordsRequest') {
          const { drawingId, isNew } = event.payload
          setWriting({ id: drawingId, isNew })
        }
      }),
    [events],
  )
  const stopWriting = useCallback(() => setWriting(null), [])

  const colorOf = useCallback(
    (tool: DrawingToolType) =>
      drawingStyleDefaults[tool]?.color ?? drawingHue(tool),
    [drawingStyleDefaults],
  )

  const byId = (id: string | null): DrawingObject | undefined =>
    id === null ? undefined : drawings.find((drawing) => drawing.id === id)
  const written = byId(writing?.id ?? null)
  const selected = byId(selectedId)

  return (
    <div className="draw-layer" ref={layerRef}>
      <PlacingChip
        events={events}
        keeps={drawingToolMode === 'sticky'}
        colorOf={colorOf}
        formatPrice={formatPrice}
      />
      {written ? (
        <WordsField
          key={written.id}
          chartRef={chartRef}
          events={events}
          drawing={written}
          isNew={writing?.isNew ?? false}
          onDone={stopWriting}
        />
      ) : selected?.visible && activeTool === null ? (
        <StyleBar
          key={selected.id}
          chartRef={chartRef}
          events={events}
          drawing={selected}
          runCommand={runCommand}
          onStyle={updateDrawingStyleDefault}
          onWrite={() => setWriting({ id: selected.id, isNew: false })}
          bell={bellOf(selected)}
          onTicket={fillTicketOf(selected)}
          formatPrice={formatPrice}
        />
      ) : null}
    </div>
  )
}
