// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Puts a costume on a running chart. The library draws the letters, the grid and
// what follows the pointer. The candles are its own, or a brush paints them.
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { SERIES } from '../market'
import { brushOf } from './brushes'
import { isStock, styleOf, themeOf } from './costumes'
import { fetchLetters } from './letters'
import { paintWith } from './paint'
import type {
  ChartBar,
  ChartEngine,
  PrimitivePaneRenderContext,
} from '@pairlens/fast-financial-charts'
import type { Costume } from './costumes'

/** A baseline chart without a base draws nothing at all. The prices are still
 * measured and followed. */
export const UNSEEN = { baseValue: NaN }
/** How long one candle takes to open, and how much later the last one starts. */
const OPENS = 460
const LATER = 420
/** Often enough for a flame. */
const FLICKER = 1000 / 14

/** Past where it stops, and back. */
const spring = (at: number) => {
  const left = at - 1
  return 1 + 2.4 * left ** 3 + 1.4 * left ** 2
}

export class Tailor {
  private wears: Costume
  private frame = 0
  private painted = 0
  /** When the candles started to open. */
  private wave = 0
  private lively = false

  constructor(
    readonly engine: ChartEngine,
    wears: Costume,
  ) {
    this.wears = wears
    this.show(wears, true)
  }

  show(wears: Costume, open = false) {
    this.wears = wears
    const { engine } = this
    engine.updateProps({
      theme: themeOf(wears),
      chartType: isStock(wears) ? 'candles' : 'baseline',
    })
    if (open && !reducedMotion()) this.wave = performance.now()
    this.repaint()
    this.wind()
    void fetchLetters(wears.letters).then(() => {
      // A canvas does not hear of letters that come later.
      if (this.wears !== wears) return
      engine.updateProps({ theme: themeOf(wears) })
    })
  }

  /** The flames only move while the market does, and while there is somebody to
   * see them. */
  live(on: boolean) {
    this.lively = on && !reducedMotion()
    this.wind()
  }

  dispose() {
    cancelAnimationFrame(this.frame)
  }

  private get opening() {
    return performance.now() - this.wave < OPENS + LATER
  }

  private wind() {
    cancelAnimationFrame(this.frame)
    const step = (now: number) => {
      const { opening } = this
      const flickers = this.lively && brushOf(this.wears.brush).alive
      if (opening || (flickers && now - this.painted > FLICKER)) this.repaint()
      // Once more at the end, for the last of the way.
      else if (this.wave && !opening) {
        this.wave = 0
        this.repaint()
      }
      if (opening || flickers) this.frame = requestAnimationFrame(step)
    }
    this.frame = requestAnimationFrame(step)
  }

  /** The library paints again when there is something new in it. */
  private repaint() {
    const { engine, wears } = this
    this.painted = performance.now()
    engine.removePrimitive('own-candles')
    if (isStock(wears)) return
    const { brush } = brushOf(wears.brush)
    const own = paintWith(brush, styleOf(wears, SERIES))
    engine.addPrimitive({
      ...own,
      paneRenderer: (plot) =>
        own.paneRenderer?.(this.wave ? this.opened(plot) : plot),
    })
  }

  /** The same candles on their way open, from left to right. */
  private opened(plot: PrimitivePaneRenderContext) {
    const { startIndex, endIndex } = plot.viewport
    const past = performance.now() - this.wave
    const from = Math.max(0, Math.floor(startIndex))
    const bars = plot.bars.slice()
    for (let at = from; at < bars.length; at++) {
      const wait = (LATER * (at - from)) / Math.max(1, endIndex - from)
      const share = Math.max(0, Math.min(1, (past - wait) / OPENS))
      const bar = bars[at]
      const reach = (price: number) =>
        bar.close + (price - bar.close) * spring(share)
      bars[at] = {
        ...bar,
        open: reach(bar.open),
        high: reach(bar.high),
        low: reach(bar.low),
      } satisfies ChartBar
    }
    return { ...plot, bars }
  }
}
