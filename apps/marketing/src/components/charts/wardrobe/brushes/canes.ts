// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

export const brush: Brush = ({ ctx, candles, wide }) => {
  for (const { color, x, left, top, tall, high, low } of candles) {
    // The wick and the body are one shape, so the stripes run through both.
    const shape = new Path2D()
    const thin = wide * 0.26
    shape.roundRect(x - thin / 2, high, thin, low - high, thin / 2)
    shape.roundRect(
      left,
      top,
      wide,
      Math.max(tall, wide * 0.4),
      Math.min(wide, Math.max(tall, wide * 0.4)) / 2,
    )
    ctx.save()
    ctx.clip(shape)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(left, high, wide, low - high + wide)
    ctx.fillStyle = color
    for (let y = high - wide; y < low + wide; y += wide * 0.62) {
      ctx.beginPath()
      ctx.moveTo(left, y + wide * 0.7)
      ctx.lineTo(left + wide, y)
      ctx.lineTo(left + wide, y + wide * 0.34)
      ctx.lineTo(left, y + wide * 1.04)
      ctx.fill()
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)'
    ctx.fillRect(x + wide * 0.22, high, wide, low - high + wide)
    ctx.restore()
  }
}
