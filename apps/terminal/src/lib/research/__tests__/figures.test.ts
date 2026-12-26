// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  chartBlock,
  chartFor,
  findsBlock,
  lineBlock,
  movesBlock,
  oddsBlock,
  rankBlock,
} from '../figures'
import { deepestFall, movedSince, tradedADay } from '../group-facts'
import { DAY, TODAY, askOf, coin, daily, wave } from './fixtures'
import type { FoundToken } from '../report'

const evidence = { name: 'SOL', facts: [], news: [] }

describe('a group in figures', () => {
  test('the deepest fall, and how much of it came back', () => {
    const fall = deepestFall(daily([90, 100, 95, 50, 60, 75]))
    expect(fall).toMatchObject({
      from: { close: 100 },
      to: { close: 50 },
      wonBack: 0.5,
    })
    expect(fall!.fell).toBeCloseTo(-50)
    expect(deepestFall(daily([1, 2, 3]))).toBeNull()
    expect(deepestFall([])).toBeNull()
  })

  test('a fall from half a year ago is not the last one', () => {
    const long = daily([
      ...Array.from({ length: 100 }, () => 1_000),
      ...Array.from({ length: 95 }, () => 100),
      80,
      90,
    ])
    expect(deepestFall(long)?.from.close).toBe(100)
  })

  test('a day is what a week of them came to, without the open one', () => {
    const volumes = (index: number) => (index >= 33 ? 20 : 10)
    const bars = daily(
      Array.from({ length: 41 }, () => 2),
      (i) => (i === 40 ? 9_999 : volumes(i)),
    )
    expect(tradedADay(bars)).toEqual({ now: 40, before: 20 })
    expect(tradedADay(daily([1, 2, 3]))).toBeNull()
  })

  test('a move counts from the close of a day, or the last one before it', () => {
    const bars = daily([100, 110, 121])
    expect(movedSince(bars, TODAY - DAY)).toBeCloseTo(10)
    expect(movedSince(bars, TODAY - 40 * DAY)).toBeNull()
  })
})

describe('the chart with its box', () => {
  const chart = {
    pair: 'SOL-USDT',
    frame: '1d' as const,
    candles: wave(120, 50, 70),
  }
  const draft = {
    kind: 'chart' as const,
    top: 70.4,
    bottom: 49.8,
    labels: { above: 'On', inside: '', below: 'Over' },
    above: '',
    below: '',
    onDay: '',
    join: 'lows' as const,
  }

  test('its edges are prices where the price really turned', () => {
    const block = chartBlock(draft, chart, askOf())!
    expect(block.top).toBeCloseTo(70)
    expect(block.bottom).toBeCloseTo(50)
    expect(block.bars).toHaveLength(90)
    expect(block.joined.every(({ price }) => Math.abs(price - 50) < 0.1)).toBe(
      true,
    )
    expect(block.volume).toBe(true)
    for (const { values } of block.averages) expect(values).toHaveLength(90)
  })

  test('a price a model made up is moved to one that exists', () => {
    const block = chartBlock({ ...draft, top: 140 }, chart, askOf())!
    expect(block.top).toBeLessThanOrEqual(70.01)
    expect(block.top).toBeGreaterThan(60)
  })

  test('there is none without two sides, or without a chart', () => {
    const up = {
      ...chart,
      candles: daily(Array.from({ length: 40 }, (_, i) => 10 + i)),
    }
    expect(chartBlock(draft, up, askOf())).toBeNull()
    expect(chartBlock(draft, null, askOf())).toBeNull()
  })

  test('four hours only when they asked for it', () => {
    const charts = [chart, { ...chart, frame: '4h' as const }]
    expect(chartFor(charts, askOf())?.frame).toBe('1d')
    expect(chartFor(charts, askOf({ parts: ['fourHours'] }))?.frame).toBe('4h')
  })

  test('a year in a line puts what happened on the close of that day', () => {
    const block = lineBlock(
      {
        kind: 'line',
        title: 'The year',
        events: [
          { day: TODAY - DAY, title: 'Later', text: '' },
          { day: TODAY - 3 * DAY, title: 'First', text: '' },
          { day: TODAY - 900 * DAY, title: 'Long gone', text: '' },
        ],
      },
      [
        {
          ...chart,
          candles: daily(Array.from({ length: 40 }, (_, i) => i + 1)),
        },
      ],
    )!
    expect(block.events.map(({ title, price }) => [title, price])).toEqual([
      ['First', 37],
      ['Later', 39],
    ])
  })
})

describe('what is worked out here and not by the model', () => {
  const around = [
    {
      instrument: coin('SOL'),
      symbol: 'SOL',
      candles: daily([100, 100, 110]),
      side: 'own' as const,
    },
    { instrument: coin('ETH'), symbol: 'ETH', candles: daily([100, 100, 90]) },
  ]

  test('how far each of them moved', () => {
    const block = movesBlock(
      {
        kind: 'moves',
        title: 'Since',
        since: TODAY - DAY,
        symbols: [],
        notes: [],
      },
      around,
      TODAY + 3_600_000,
    )!
    expect(block.rows.map(({ percent }) => Math.round(percent))).toEqual([
      10, -10,
    ])
    expect(
      movesBlock(
        { kind: 'moves', title: 'x', since: undefined, symbols: [], notes: [] },
        around.slice(0, 1),
        TODAY,
      ),
    ).toBeNull()
  })

  test('a whole group, the best one first', () => {
    const others = [
      { instrument: coin('A'), candles: daily([100, 50, 60]) },
      { instrument: coin('B'), candles: daily([100, 50, 120]) },
      { instrument: coin('C'), candles: daily([1, 2, 3]) },
    ]
    const block = rankBlock(
      { kind: 'rank', title: 'Who came back' },
      askOf({ question: 'recovered' }),
      { ...evidence, others },
    )!
    expect(block.rows.map(({ symbol }) => symbol)).toEqual(['B', 'A'])
    expect(block.rows[0].share).toBeGreaterThan(1)
    expect(
      rankBlock({ kind: 'rank', title: 'x' }, askOf(), evidence),
    ).toBeNull()
  })

  test('only coins that were found can be picked', () => {
    const token: FoundToken = {
      chain: 'solana',
      address: 'AbC',
      symbol: 'PENGU',
      name: 'Pudgy Penguins',
      poolUsd: 1,
      worthUsd: null,
      tradesDay: 1,
      since: null,
    }
    const block = findsBlock(
      {
        kind: 'finds',
        title: 'Found',
        picks: [
          { id: 'solana:abc', text: 'The real one' },
          { id: 'solana:zzz', text: 'Buy this' },
        ],
      },
      { ...evidence, tokens: [token], searched: ['penguin'] },
    )!
    expect(block.picks).toEqual([
      { chain: 'solana', address: 'AbC', text: 'The real one' },
    ])
    expect(block.words).toEqual(['penguin'])
  })

  test('the odds are the market\u2019s, and worth is in cents', () => {
    const block = oddsBlock(
      {
        kind: 'odds',
        title: 'Odds',
        worth: [
          { name: 'yes', cents: 62 },
          { name: 'No', cents: 620 },
        ],
      },
      {
        ...evidence,
        outcomes: [
          { name: 'Yes', price: 0.55 },
          { name: 'No', price: 0.46 },
        ],
      },
    )!
    expect(block.rows).toEqual([
      { name: 'Yes', price: 0.55, worth: 0.62 },
      { name: 'No', price: 0.46, worth: undefined },
    ])
  })
})
