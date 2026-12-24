// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

export const brush: Brush = ({ ctx, candles, wide, round, ink }) => {
  ctx.lineJoin = 'round'
  const line = Math.max(1.5, wide * 0.14)
  const away = Math.max(2, wide * 0.24)
  for (const { color, x, left, top, tall, high, low } of candles) {
    const corner = (Math.min(wide, tall) / 2) * round
    ctx.strokeStyle = ink
    ctx.lineWidth = line * 1.3
    ctx.beginPath()
    ctx.moveTo(x, high)
    ctx.lineTo(x, low)
    ctx.stroke()
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.roundRect(left + away, top + away, wide, tall, corner)
    ctx.fill()
    ctx.fillStyle = color
    ctx.lineWidth = line
    ctx.beginPath()
    ctx.roundRect(left, top, wide, tall, corner)
    ctx.fill()
    ctx.stroke()
  }
}
