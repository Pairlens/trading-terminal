// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Draws the candles of a look by hand, as a primitive of the library: something
// of your own that it paints with every frame, in the place of the prices. A
// brush only has to say what one market looks like. "Copy the code" hands out
// this file and the brush word for word, so both stay plain JavaScript with the
// types on a line of their own.
import type {
  PrimitivePaneRenderContext,
  SeriesPrimitiveInput,
} from '@pairlens/fast-financial-charts'
import type { Brush, Plot, Style } from './types'

/** The same throw of the dice for the same candle, however often it is
 * painted. */
export const dice = (seed: number, side = 0) => {
  const throwOf =
    Math.sin((seed % 99991) * 12.9898 + side * 78.233) * 43758.5453
  return throwOf - Math.floor(throwOf)
}

export const paint = (brush: Brush, style: Style, plot: Plot) => {
  const { ctx, width, height, viewport, bars, coords } = plot
  const from = Math.max(0, Math.floor(viewport.startIndex))
  const to = Math.min(bars.length - 1, Math.ceil(viewport.endIndex))
  const room = width / (viewport.endIndex - viewport.startIndex + 1)
  const wide = Math.max(1, room * style.width)
  const candles = bars.slice(from, to + 1).map((bar, at) => {
    const up = bar.close >= bar.open
    const x = coords.indexToX(from + at)
    const top = coords.priceToY(Math.max(bar.open, bar.close))
    const bottom = coords.priceToY(Math.min(bar.open, bar.close))
    return {
      up,
      x,
      left: x - wide / 2,
      wide,
      top,
      tall: Math.max(1, bottom - top),
      high: coords.priceToY(bar.high),
      low: coords.priceToY(bar.low),
      end: coords.priceToY(bar.close),
      color: up ? style.up : style.down,
      seed: Math.round(bar.ts / 60000),
    }
  })
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width, height)
  ctx.clip()
  if (style.glow > 0)
    for (const { color, left, top, tall } of candles) {
      ctx.fillStyle = color
      for (const share of [0.5, 0.3, 0.15]) {
        const out = wide * 1.6 * share * (0.4 + style.glow)
        ctx.globalAlpha = 0.26 * style.glow
        ctx.beginPath()
        ctx.roundRect(
          left - out,
          top - out,
          wide + out * 2,
          tall + out * 2,
          wide / 2 + out,
        )
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }
  brush({ ctx, candles, wide, floor: height, dice, time: Date.now(), ...style })
  ctx.restore()
}

/** The library writes the last price in the colour of the axis, and there is
 * none when something shows through it. */
const priceTag = (ground: string, plot: PrimitivePaneRenderContext) => {
  const { ctx, width, height, bars, theme, coords } = plot
  const { close } = bars[bars.length - 1]
  const y = coords.priceToY(close)
  if (y < 0 || y > height) return
  ctx.fillStyle = ground
  ctx.font = `${theme.fontSizeAxis}px ${theme.fontFamilyMono}`
  ctx.textAlign = 'right'
  ctx.fillText(close.toFixed(0), width + theme.layout.priceAxisWidth - 6, y + 4)
}

export const paintWith = (
  brush: Brush,
  style: Style,
): SeriesPrimitiveInput => ({
  id: 'own-candles',
  seriesId: style.seriesId,
  zOrder: 'behindSeries',
  paneRenderer: (plot) => {
    paint(brush, style, plot)
    if (plot.theme.axisBackground === 'transparent')
      priceTag(style.ground, plot)
  },
})
