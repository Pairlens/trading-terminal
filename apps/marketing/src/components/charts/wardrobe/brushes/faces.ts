// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

export const brush: Brush = ({ ctx, candles, wide, faces }) => {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const size = Math.max(8, wide)
  ctx.font = `${size}px 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif`
  for (const { up, color, x, top, tall, high, low } of candles) {
    ctx.fillStyle = color
    ctx.globalAlpha = 0.6
    ctx.fillRect(x - 1, high, 2, low - high)
    ctx.globalAlpha = 1
    const count = Math.max(1, Math.round(tall / size))
    const apart = Math.max(tall, size) / count
    const start = top + tall / 2 - ((count - 1) * apart) / 2
    for (let i = 0; i < count; i++)
      ctx.fillText(faces[up ? 0 : 1], x, start + i * apart + size * 0.06)
  }
}
