// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

export const brush: Brush = ({ ctx, candles, wide }) => {
  for (const { color, x, top, tall, high, low } of candles) {
    ctx.fillStyle = ctx.strokeStyle = color
    ctx.lineWidth = Math.max(1, wide * 0.08)
    ctx.beginPath()
    ctx.moveTo(x, high)
    ctx.lineTo(x, low)
    ctx.stroke()
    const count = Math.max(1, Math.round(tall / wide))
    const apart = Math.max(tall, wide) / count
    const start = top + tall / 2 - ((count - 1) * apart) / 2
    for (let i = 0; i < count; i++) {
      const y = start + i * apart
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, wide / 2, 0, 7)
      ctx.fill()
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)'
      ctx.beginPath()
      ctx.arc(x, y, wide / 2, 0.2, 2.2)
      ctx.fill()
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
      ctx.beginPath()
      ctx.arc(x - wide * 0.16, y - wide * 0.18, wide * 0.11, 0, 7)
      ctx.fill()
    }
  }
}
