// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

// The price is the edge of the nearest hill, and the others are further away.
export const brush: Brush = ({ ctx, candles, floor, up, down, ground }) => {
  const hill = (color: string, rise: number, late: number, alpha: number) => {
    const shade = ctx.createLinearGradient(0, 0, 0, floor)
    shade.addColorStop(0.1, color)
    shade.addColorStop(1, ground)
    ctx.fillStyle = shade
    ctx.globalAlpha = alpha
    ctx.beginPath()
    ctx.moveTo(candles[0].x, floor)
    candles.forEach(({ x }, at) => {
      const far = candles[Math.max(0, at - late)]
      const near = candles[Math.max(0, at - late - 1)]
      ctx.lineTo(x, (far.end + near.end) / 2 - rise)
    })
    ctx.lineTo(candles[candles.length - 1].x, floor)
    ctx.fill()
    ctx.globalAlpha = 1
  }
  if (!candles.length) return
  hill(down, floor * 0.16, 9, 0.35)
  hill(down, floor * 0.07, 4, 0.55)
  hill(up, 0, 0, 1)
}
