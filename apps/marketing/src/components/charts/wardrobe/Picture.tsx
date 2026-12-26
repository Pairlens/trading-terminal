// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Candles painted once on a plain canvas: small, for a button that has to say
// what they look like, or as big as a chart in a browser without WebGL2.
import { useEffect, useRef } from 'react'
import { brushOf } from './brushes'
import { styleOf } from './costumes'
import { paint } from './paint'
import type { ChartBar } from '@pairlens/fast-financial-charts'
import type { Costume } from './costumes'

const bar = (open: number, close: number, ts: number): ChartBar => ({
  ts: ts * 60_000,
  open,
  close,
  high: Math.max(open, close) + 0.12,
  low: Math.min(open, close) - 0.12,
  volume: 0,
})
/** One up and one down, to fit in any button. */
export const TWO = [bar(0.2, 0.78, 5), bar(0.72, 0.34, 7)]
export const FEW = [
  bar(0.1, 0.42, 5),
  bar(0.42, 0.25, 6),
  bar(0.25, 0.6, 7),
  bar(0.6, 0.5, 8),
  bar(0.5, 0.86, 9),
]

export function Picture({
  wears,
  bars,
}: {
  wears: Costume
  bars: ReadonlyArray<ChartBar>
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { offsetWidth: width, offsetHeight: height } = canvas
    if (!width || !height) return
    const scale = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = width * scale
    canvas.height = height * scale
    ctx.scale(scale, scale)
    const low = Math.min(...bars.map((one) => one.low))
    const high = Math.max(...bars.map((one) => one.high))
    paint(brushOf(wears.brush).brush, styleOf(wears, ''), {
      ctx,
      width,
      height,
      bars: [...bars],
      viewport: { startIndex: 0, endIndex: bars.length - 1 },
      coords: {
        priceToY: (price) =>
          height * (0.97 - (0.94 * (price - low)) / (high - low)),
        indexToX: (index) => ((index + 0.5) * width) / bars.length,
      },
    })
  }, [wears, bars])
  return <canvas ref={ref} aria-hidden="true" />
}
