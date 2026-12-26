// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

// A glass tube is a thin bright line with wider, weaker ones under it.
export const brush: Brush = ({ ctx, candles, wide, round, up, down }) => {
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const color of [up, down]) {
    const tubes = new Path2D()
    for (const candle of candles) {
      if (candle.color !== color) continue
      const { x, left, top, tall, high, low } = candle
      tubes.moveTo(x, high)
      tubes.lineTo(x, top)
      tubes.moveTo(x, top + tall)
      tubes.lineTo(x, low)
      tubes.roundRect(left, top, wide, tall, (Math.min(wide, tall) / 2) * round)
    }
    ctx.fillStyle = ctx.strokeStyle = color
    ctx.globalAlpha = 0.16
    ctx.fill(tubes)
    for (const [width, alpha] of [
      [11, 0.14],
      [6, 0.3],
      [2.4, 1],
    ]) {
      ctx.lineWidth = width
      ctx.globalAlpha = alpha
      ctx.stroke(tubes)
    }
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 0.9
    ctx.globalAlpha = 0.75
    ctx.stroke(tubes)
  }
}
