// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

// Spelled out: UP going up, DOWN going down.
export const brush: Brush = ({ ctx, candles, wide }) => {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const size = Math.max(7, wide * 1.15)
  const line = size * 0.82
  ctx.font = `800 ${size}px 'JetBrains Mono Variable', ui-monospace, monospace`
  for (const { up, color, x, top, tall, high, low } of candles) {
    const word = up ? 'PU' : 'DOWN'
    const count = Math.max(1, Math.round(tall / line))
    ctx.fillStyle = color
    for (let i = 0; i < count; i++)
      ctx.fillText(
        up ? word[(count - 1 - i) % 2 ? 0 : 1] : word[i % 4],
        x,
        top + tall / 2 + (i - (count - 1) / 2) * line,
      )
    ctx.globalAlpha = 0.45
    ctx.fillRect(x - 0.75, high, 1.5, Math.max(0, top - high - 1))
    ctx.fillRect(
      x - 0.75,
      top + tall + 1,
      1.5,
      Math.max(0, low - top - tall - 1),
    )
    ctx.globalAlpha = 1
  }
}
