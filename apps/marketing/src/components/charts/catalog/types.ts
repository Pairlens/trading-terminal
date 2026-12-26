// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// /charts/chart-types: every way the library can draw a price, with what each
// one leaves out and what it is good for.
import { slugOf } from './shelves'
import type { ChartType, PriceScaleMode } from '@pairlens/fast-financial-charts'
import type { Item, Shelf } from './shelves'

export type TypeItem = Item<ChartType>
export type ScaleItem = Item<PriceScaleMode>

const of = <TType extends string>(
  type: TType,
  name: string,
  says: string,
): Item<TType> => ({
  slug: slugOf(name),
  name,
  says,
  type,
})

export const CHART_TYPES: ReadonlyArray<Shelf<TypeItem>> = [
  {
    name: 'Candles and bars',
    question: 'How did the price move during each period?',
    answer: 'Candles and bars.',
    on: 'gold',
    items: [
      of(
        'candles',
        'Candles',
        'Where the price opened and closed is the body. How far it went is the wick.',
      ),
      of(
        'hollowCandles',
        'Hollow candles',
        'The candles that rise are empty inside, so a run of them stands out.',
      ),
      of(
        'heikinAshi',
        'Heikin Ashi',
        'Each candle is averaged with the one before, and a trend keeps one color for longer.',
      ),
      of(
        'bar',
        'Bars',
        'The same four prices as a candle, with a tick to the left for the open and one to the right for the close.',
      ),
      of(
        'highLow',
        'High and low',
        'One block from the lowest to the highest price, and nothing about what happened in between.',
      ),
    ],
  },
  {
    name: 'Lines and areas',
    question: 'What if I only want the price?',
    answer: 'Line and area charts.',
    on: 'magenta',
    items: [
      of(
        'area',
        'Area',
        'A line with color under it. It reads well when it is small.',
      ),
      of('line', 'Line', 'Goes from close to close, and leaves out the rest.'),
      of(
        'stepLine',
        'Step line',
        'Stays flat until the next close, for things that change in jumps.',
      ),
      of(
        'baseline',
        'Baseline',
        'One color over a price that you pick, and another one under it. What you paid, for example.',
      ),
      of(
        'hlcArea',
        'HLC area',
        'The highs, the lows and the closes as three lines, with the room between them filled.',
      ),
      of(
        'histogram',
        'Histogram',
        'Bars that go up or down from a value that you pick.',
      ),
      of(
        'column',
        'Columns',
        'A bar from the bottom for every close, in the color of its last move.',
      ),
    ],
  },
  {
    name: 'Without time',
    question: 'Can I filter out quiet periods?',
    answer: 'Charts driven by price moves.',
    on: 'iris',
    items: [
      of(
        'renko',
        'Renko',
        'A new brick only after the price has moved by the size of one. Quiet hours take no room.',
      ),
      of(
        'lineBreak',
        'Line break',
        'A new block for a new high or low. To turn around, the price has to break the last three.',
      ),
      of(
        'kagi',
        'Kagi',
        'Goes on for as long as the price does, and starts again when it turns by enough.',
      ),
      of(
        'pointFigure',
        'Point and figure',
        'Columns that rise and columns that fall. A small move against the last one is left out.',
      ),
    ],
  },
]

/** Not a type, and the last shelf of the same page. */
export const SCALES: Shelf<ScaleItem> = {
  name: 'Price scales',
  question: 'How do I compare big price moves?',
  answer: '4 price scales.',
  on: 'orange',
  items: [
    of(
      'logarithmic',
      'Logarithmic',
      'Twice as much is always the same step up, so the early days do not end up as a flat line.',
    ),
    of('normal', 'Normal', 'Every dollar is as high as the next one.'),
    of(
      'percentage',
      'Percentage',
      'How far it is from the first candle you can see.',
    ),
    of(
      'indexedTo100',
      'Indexed to 100',
      'The first candle you can see is 100. Good for a fund against its index.',
    ),
  ],
}
