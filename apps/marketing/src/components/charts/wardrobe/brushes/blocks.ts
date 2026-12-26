// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

export const brush: Brush = ({ ctx, candles, wide, round }) => {
  ctx.lineCap = round ? 'round' : 'butt'
  ctx.lineWidth = Math.max(1, wide * (0.14 + round * 0.1))
  for (const { color, x, left, top, tall, high, low } of candles) {
    ctx.fillStyle = ctx.strokeStyle = color
    ctx.beginPath()
    ctx.moveTo(x, high)
    ctx.lineTo(x, low)
    ctx.stroke()
    ctx.beginPath()
    ctx.roundRect(left, top, wide, tall, (Math.min(wide, tall) / 2) * round)
    ctx.fill()
  }
}
