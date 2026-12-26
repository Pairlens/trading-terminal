// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

// Toy bricks, one on top of the other, with their studs showing on the last.
export const brush: Brush = ({ ctx, candles, wide, dice }) => {
  for (const { color, seed, x, left, top, tall, high, low } of candles) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)'
    ctx.fillRect(x - wide * 0.06, high, wide * 0.12, low - high)
    const count = Math.max(1, Math.round(tall / (wide * 0.62)))
    const height = tall / count
    const stud = Math.min(height * 0.4, wide * 0.18)
    ctx.fillStyle = color
    ctx.fillRect(left + wide * 0.13, top - stud, wide * 0.28, stud + 1)
    ctx.fillRect(left + wide * 0.59, top - stud, wide * 0.28, stud + 1)
    for (let i = 0; i < count; i++) {
      const y = top + i * height
      ctx.fillStyle = color
      ctx.fillRect(left, y, wide, height)
      ctx.fillStyle = `rgba(0, 0, 0, ${dice(seed, i) * 0.16})`
      ctx.fillRect(left, y, wide, height)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
      ctx.fillRect(left, y, wide, Math.max(1, height * 0.12))
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)'
      ctx.fillRect(left, y + height - 1, wide, 1)
    }
  }
}
