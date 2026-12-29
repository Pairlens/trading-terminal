// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The name of every compared line, at the end of it.
 *
 * Drawn by the chart, so a tag is where its line is in the same frame, however
 * fast somebody scrolls. The chart tells whoever draws on it about the scale of
 * its own pair only; where the others are follows from the way they are drawn.
 */
import { useEffect, useRef } from 'react'
import { useComparedLines } from './use-compared-lines'
import type { RefObject } from 'react'
import type {
  Chart,
  CompareMode,
  PrimitivePaneRenderContext,
} from '@pairlens/fast-financial-charts/types'

import type { ComparedLine } from './use-compared-lines'
import { useOptionalChartConfig } from '@/lib/chart-terminal-context'
import { INK_ON_LINE } from '@/lib/compare/line-colors'
import { ownScaleY, placeTags } from '@/lib/compare/line-tags'
import {
  firstAtOrAfter,
  moveOnScreen,
  spanOnScreen,
} from '@/lib/compare/compare-moves'

const ID = 'compared-names'
const HEIGHT = 18
const FONT = "600 12px 'Space Grotesk Variable', sans-serif"
/** The name of an answer to a question can be a sentence. */
const LONGEST = 22

type Shown = {
  lines: ReadonlyArray<ComparedLine>
  compareMode: CompareMode
  inverted: boolean
}

/** Draws nothing itself. Its own component, so the chart around it does not
    render for what only the names need to know. */
export function LineTags({ chartRef }: { chartRef: RefObject<Chart | null> }) {
  const lines = useComparedLines()
  const config = useOptionalChartConfig()
  const shown: Shown = {
    lines,
    compareMode: config?.compareScaleMode ?? 'indexed',
    inverted: config?.invertedScale ?? false,
  }
  const latest = useRef(shown)
  latest.current = shown
  const main = lines[0]?.id
  // A chart that was made anew has forgotten what is drawn on it.
  const engine = config?.chartEpoch

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !main) return
    chart.addPrimitive({
      id: ID,
      seriesId: main,
      zOrder: 'topmost',
      paneRenderer: (view) => paintTags(chart, view, latest.current),
    })
    return () => {
      chart.removePrimitive(ID)
    }
  }, [chartRef, engine, main])

  return null
}

function paintTags(
  chart: Chart,
  view: PrimitivePaneRenderContext,
  { lines, compareMode, inverted }: Shown,
) {
  const { ctx, width, height, viewport, bars, coords, priceScaleMode } = view
  const span = spanOnScreen(bars, viewport)
  const first = span && moveOnScreen(bars, span)
  if (!first) return

  ctx.font = FONT
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'

  const tags = lines.flatMap((line) => {
    const own = line.kind === 'main' ? bars : chart.data(line.id)
    const move = moveOnScreen(own, span)
    if (!move) return []
    const y =
      line.kind === 'main'
        ? coords.priceToY(move.close)
        : compareMode === 'indexed'
          ? // The same distance from the start, in prices of the main line.
            coords.priceToY((first.base * move.close) / move.base)
          : compareMode === 'price'
            ? coords.priceToY(move.close)
            : ownScaleY(own, span, move.close, {
                height,
                inverted,
                logarithmic: priceScaleMode === 'logarithmic',
              })
    // Under the candle that was open then. The other venue may have none that
    // opened at the same moment.
    const x = coords.indexToX(firstAtOrAfter(bars, move.ts + 1) - 1)
    if (!Number.isFinite(y)) return []
    const text =
      line.name.length > LONGEST
        ? `${line.name.slice(0, LONGEST - 1).trimEnd()}…`
        : line.name
    const wide = Math.ceil(ctx.measureText(text).width) + 12
    return [{ y, x, text, wide, color: line.color }]
  })

  const tops = placeTags(
    tags.map((tag) => tag.y - HEIGHT / 2),
    HEIGHT + 2,
    height,
  )
  tags.forEach(({ x, text, wide, color }, index) => {
    const left = Math.max(2, Math.min(x + 9, width - wide - 4))
    const top = tops[index]
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(left, top, wide, HEIGHT, 5)
    ctx.fill()
    ctx.fillStyle = INK_ON_LINE
    ctx.fillText(text, left + 6, top + HEIGHT / 2 + 1)
  })
}
