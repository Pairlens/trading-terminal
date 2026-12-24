// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { PrimitivePaneRenderContext } from '@pairlens/fast-financial-charts'

/** Where the candles go: a chart, or a button that shows what they look like. */
export type Plot = Pick<
  PrimitivePaneRenderContext,
  'ctx' | 'width' | 'height' | 'viewport' | 'bars'
> & {
  coords: Pick<PrimitivePaneRenderContext['coords'], 'priceToY' | 'indexToX'>
}

export interface Candle {
  /** It closed higher than it opened. */
  up: boolean
  /** The middle of it. */
  x: number
  left: number
  wide: number
  /** The body, from its highest edge down. */
  top: number
  tall: number
  high: number
  low: number
  /** Where the price ended. */
  end: number
  color: string
  /** A number of its own that never changes, for `dice`. */
  seed: number
}

export interface Style {
  seriesId: string
  /** How much of its place a candle takes, 0 to 1. */
  width: number
  /** 0 is a sharp corner, 1 as round as it goes. */
  round: number
  glow: number
  ground: string
  /** The colour of letters on that ground. */
  ink: string
  up: string
  down: string
  /** What a candle is made of when it is made of pictures. */
  faces: ReadonlyArray<string>
}

export interface Canvas extends Style {
  ctx: CanvasRenderingContext2D
  candles: ReadonlyArray<Candle>
  wide: number
  /** Where the chart ends at the bottom. */
  floor: number
  dice: (seed: number, side?: number) => number
  /** Milliseconds, for what flickers. */
  time: number
}

export type Brush = (canvas: Canvas) => void
