// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

export const brush: Brush = ({ ctx, candles, wide, round }) => {
  const line = Math.max(1.5, wide * 0.12)
  ctx.lineWidth = line
  for (const { color, x, left, top, tall, high, low } of candles) {
    const height = Math.max(line, tall - line)
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.moveTo(x, high)
    ctx.lineTo(x, top)
    ctx.moveTo(x, top + tall)
    ctx.lineTo(x, low)
    ctx.roundRect(
      left + line / 2,
      top + line / 2,
      wide - line,
      height,
      (Math.min(wide, tall) / 2) * round,
    )
    ctx.stroke()
  }
}
