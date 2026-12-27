// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { createCustomIndicatorPresenter } from '../custom-indicator-presenter'
import type {
  ChartTheme,
  IndicatorPresenterContext,
} from '@pairlens/fast-financial-charts/types'

const HEIGHT = 400
const CLOSES = [100, 200, 400]

/** A canvas that notes the heights a line goes through. */
const draw = (
  pane: 'overlay' | 'separate',
  priceToY: (price: number) => number,
): Array<number> => {
  const heights: Array<number> = []
  const note = (_x: number, y: number) => heights.push(y)
  const ctx = new Proxy(
    {},
    {
      get: (_target, name) =>
        name === 'moveTo' || name === 'lineTo' ? note : () => {},
      set: () => true,
    },
  ) as unknown as CanvasRenderingContext2D

  const bars = CLOSES.map((close, index) => ({
    ts: index * 60_000,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  }))
  const context: IndicatorPresenterContext = {
    ctx,
    width: 300,
    height: HEIGHT,
    viewport: { startIndex: 0, endIndex: 2 },
    bars,
    values: bars.map(({ ts, close }) => ({ ts, average: close })),
    indicator: {
      id: 'mine',
      type: 'custom:mine',
      seriesId: 'price',
      pane,
      params: {},
      color: '#fff',
      visible: true,
    },
    compareMode: 'price',
    theme: {} as ChartTheme,
    priceToY,
  }
  createCustomIndicatorPresenter({
    series: [
      { key: 'average', title: 'Average', style: 'line', color: '#fff' },
    ],
  })(context)
  return heights
}

/** A logarithmic axis turned upside down, from 100 at the top to 400. */
const upsideDownLog = (price: number) => (Math.log2(price / 100) / 2) * HEIGHT

describe('an indicator somebody wrote in Python', () => {
  test('stands on the candles, whatever the scale', () => {
    expect(draw('overlay', upsideDownLog)).toEqual([0, 200, 400])
  })

  test('has a scale of its own in a strip of its own', () => {
    const [first, second, third] = draw('separate', () => {
      throw new Error('A strip knows no prices')
    })
    expect(first).toBeGreaterThan(second)
    expect(second).toBeGreaterThan(third)
  })
})
