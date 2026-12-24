// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

// Real candles. A minute that went up is lit, one that went down is blown out.
export const brush: Brush = ({ ctx, candles, wide, dice, time }) => {
  ctx.lineCap = 'round'
  for (const { up, color, seed, x, left, top, tall, high, low } of candles) {
    ctx.strokeStyle = color
    ctx.lineWidth = Math.max(1, wide * 0.1)
    ctx.beginPath()
    ctx.moveTo(x, top + tall)
    ctx.lineTo(x, low)
    ctx.stroke()

    ctx.save()
    ctx.beginPath()
    ctx.roundRect(left, top, wide, tall, Math.min(wide, tall) * 0.2)
    ctx.fillStyle = '#fffaf0'
    ctx.fill()
    ctx.clip()
    ctx.fillStyle = color
    for (let y = top - wide; y < top + tall + wide; y += wide * 0.8) {
      ctx.beginPath()
      ctx.moveTo(left, y + wide * 0.6)
      ctx.lineTo(left + wide, y)
      ctx.lineTo(left + wide, y + wide * 0.4)
      ctx.lineTo(left, y + wide)
      ctx.fill()
    }
    ctx.restore()

    const tip = Math.min(high, top - wide * 0.28)
    ctx.strokeStyle = '#4a3426'
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x, tip)
    ctx.stroke()
    const sway = Math.sin(time / 190 + dice(seed) * 9)
    if (up) {
      for (const size of [1, 0.58]) {
        const height = wide * size * (1.15 + dice(seed, 1) * 0.3 + sway * 0.12)
        const half = wide * 0.36 * size
        ctx.fillStyle = size < 1 ? '#ffe066' : '#ff8a1f'
        ctx.beginPath()
        ctx.moveTo(x + sway * wide * 0.1 * size, tip - height)
        ctx.quadraticCurveTo(x + half * 1.5, tip - height * 0.25, x, tip + 1)
        ctx.quadraticCurveTo(
          x - half * 1.5,
          tip - height * 0.25,
          x + sway * wide * 0.1 * size,
          tip - height,
        )
        ctx.fill()
      }
    } else {
      ctx.globalAlpha = 0.45
      ctx.strokeStyle = '#8d8496'
      ctx.beginPath()
      ctx.moveTo(x, tip - 2)
      ctx.bezierCurveTo(
        x + wide * 0.5,
        tip - wide * 0.5,
        x - wide * 0.5,
        tip - wide * 0.9,
        x + sway * wide * 0.2,
        tip - wide * 1.4,
      )
      ctx.stroke()
      ctx.globalAlpha = 1
    }
  }
}
