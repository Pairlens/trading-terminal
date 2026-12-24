// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Brush } from '../types'

// Only where each minute ended, from one to the next.
export const brush: Brush = ({ ctx, candles, width, round, up }) => {
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.lineWidth = 1.5 + width * 8
  ctx.strokeStyle = up
  ctx.beginPath()
  candles.forEach(({ x, end }, at) => {
    const next = candles[at + 1] ?? { x, end }
    const share = 0.5 * round
    ctx.lineTo(x - (next.x - x) * share, end)
    ctx.quadraticCurveTo(
      x,
      end,
      x + (next.x - x) * share,
      end + (next.end - end) * share,
    )
  })
  ctx.stroke()
}
