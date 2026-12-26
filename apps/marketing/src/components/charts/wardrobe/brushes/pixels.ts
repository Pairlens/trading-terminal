// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

export const brush: Brush = ({ ctx, candles, wide }) => {
  const dot = Math.max(2, Math.round(wide / 4))
  const snap = (value: number) => Math.round(value / dot) * dot
  for (const { color, x, top, tall, high, low } of candles) {
    const left = snap(x) - dot * 2
    const y = snap(top)
    const height = Math.max(dot, snap(tall))
    ctx.fillStyle = color
    ctx.fillRect(left + dot, snap(high), dot * 2, snap(low - high))
    ctx.fillRect(left, y, dot * 4, height)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.fillRect(left, y, dot * 3, dot)
    ctx.fillRect(left, y, dot, height - dot)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.fillRect(left + dot, y + height - dot, dot * 3, dot)
    ctx.fillRect(left + dot * 3, y + dot, dot, height - dot)
  }
}
