// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A report's box on the real chart, as drawings that can be moved, resized and
 * deleted like any other.
 */
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type { ChartServiceHandle } from '@/lib/assistant-core/chart-service'
import type { ChartBlock } from './report'
import { ASSISTANT_HUE } from '@/lib/drawing-look'
import { loadDrawingsForKey, saveDrawingsForKey } from '@/lib/saved-drawings'

const drawnBy = (id: string) => `research-${id}-`

export function drawingsOf(
  reportId: string,
  { bars, top, bottom, joined }: ChartBlock,
  until: number,
): Array<DrawingObject> {
  const from = bars.at(-1)?.[0]
  if (from === undefined) return []
  const look = {
    color: ASSISTANT_HUE,
    lineWidth: 1.5,
    visible: true,
  }
  const box: DrawingObject = {
    ...look,
    id: `${drawnBy(reportId)}box`,
    type: 'rectangle',
    lineStyle: 'dashed',
    fillColor: ASSISTANT_HUE,
    fillOpacity: 0.16,
    points: [
      { ts: from, price: top },
      { ts: until, price: bottom },
    ],
  }
  return joined.length > 1
    ? [
        box,
        {
          ...look,
          id: `${drawnBy(reportId)}joined`,
          type: 'polyline',
          points: joined.map(({ at, price }) => ({ ts: at, price })),
        },
      ]
    : [box]
}

/**
 * Puts them there, once: pressing it again brings back what was moved away
 * instead of a second box on top of the first.
 */
export function putOnChart(
  { market, id }: MarketRef,
  drawings: ReadonlyArray<DrawingObject>,
  chart: ChartServiceHandle | null,
): void {
  const ids = new Set(drawings.map((drawing) => drawing.id))
  const key = `${market}:${id}`
  const engine = chart?.chartRef.current
  // A chart that is up already (the phone's never goes away) has read what
  // was saved, and would write over it.
  if (engine && chart.market === market && chart.pair === id) {
    for (const drawingId of ids)
      engine.executeCommand({
        type: 'removeDrawing',
        payload: { id: drawingId },
      })
    for (const drawing of drawings)
      engine.executeCommand({ type: 'addDrawing', payload: drawing })
    return
  }
  saveDrawingsForKey(key, [
    ...loadDrawingsForKey(key).filter((drawing) => !ids.has(drawing.id)),
    ...drawings,
  ])
}
