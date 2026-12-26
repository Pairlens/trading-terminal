// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

// Every line is drawn twice by a hand that shakes a little.
export const brush: Brush = ({ ctx, candles, wide, dice }) => {
  ctx.lineCap = 'round'
  for (const { up, color, seed, x, left, top, tall, high, low } of candles) {
    let turn = 0
    const shaky = () => (dice(seed, ++turn) - 0.5) * Math.min(5, wide * 0.3)
    const line = (x1: number, y1: number, x2: number, y2: number) => {
      ctx.beginPath()
      ctx.moveTo(x1 + shaky(), y1 + shaky())
      ctx.quadraticCurveTo(
        (x1 + x2) / 2 + shaky(),
        (y1 + y2) / 2 + shaky(),
        x2 + shaky(),
        y2 + shaky(),
      )
      ctx.stroke()
    }
    const right = left + wide
    const bottom = top + tall
    ctx.strokeStyle = color
    ctx.lineWidth = Math.max(1, wide * 0.11)
    ctx.globalAlpha = 0.85
    line(x, high, x, top)
    line(x, bottom, x, low)
    for (let again = 0; again < 2; again++) {
      line(left, top, right, top)
      line(right, top, right, bottom)
      line(right, bottom, left, bottom)
      line(left, bottom, left, top)
    }
    if (up) continue
    ctx.lineWidth = Math.max(1, wide * 0.09)
    for (let y = top; y < bottom; y += Math.max(4, wide * 0.32))
      line(left, Math.min(bottom, y + wide * 0.5), right, y)
  }
}
