// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

// The price is the roof. A minute that went up has its lights on.
export const brush: Brush = ({
  ctx,
  candles,
  wide,
  floor,
  dice,
  time,
  ground,
}) => {
  for (const { up, color, seed, x, left, top, high } of candles) {
    ctx.fillStyle = color
    ctx.fillRect(
      x - Math.max(0.5, wide * 0.04),
      high,
      Math.max(1, wide * 0.08),
      top - high,
    )
    const wall = ctx.createLinearGradient(0, top, 0, floor)
    wall.addColorStop(0, color)
    wall.addColorStop(1, ground)
    ctx.globalAlpha = 0.5
    ctx.fillStyle = ground
    ctx.fillRect(left, top, wide, floor - top)
    ctx.fillStyle = wall
    ctx.fillRect(left, top, wide, floor - top)
    ctx.globalAlpha = 1
    ctx.fillStyle = color
    ctx.fillRect(left, top, wide, 2)
    const across = wide > 15 ? 3 : 2
    const step = wide / across
    const pane = step * 0.5
    for (let y = top + step * 0.7; y < floor - step; y += step * 1.1)
      for (let i = 0; i < across; i++) {
        // Now and then somebody comes home, or goes to bed.
        const moment = Math.floor(time / 6000 + dice(seed, i + y) * 40)
        const lit = dice(seed + moment, Math.round((y - top) / step) * 7 + i)
        ctx.fillStyle =
          lit < (up ? 0.62 : 0.12) ? '#ffe08a' : 'rgba(0, 0, 0, 0.35)'
        ctx.fillRect(left + step * i + (step - pane) / 2, y, pane, step * 0.62)
      }
  }
}
