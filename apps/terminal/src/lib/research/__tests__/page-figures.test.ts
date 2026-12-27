// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The writer copies the figures. The sums are the terminal's. */
import { describe, expect, test } from 'bun:test'

import {
  bridgeBlock,
  dotsBlock,
  rangesBlock,
  seriesBlock,
  tilesBlock,
} from '../page-figures'
import { DAY, TODAY, askOf, company, daily } from './fixtures'
import type { coin } from './fixtures'

const about = (instrument: ReturnType<typeof coin>) =>
  askOf({ about: { kind: 'one', ...instrument } })

describe('several things over the same time', () => {
  const draft = {
    kind: 'series' as const,
    as: 'lines' as const,
    title: 'x',
    unit: '',
    labels: ['Q1', 'Q2', 'Q3'],
    expected: 0,
    series: [
      { name: 'Sales', values: [1, null, 3, 99] },
      { name: 'Profit', values: [2] },
    ],
  }

  test('one value per label, and one figure is not a line', () => {
    expect(seriesBlock(draft, [])?.rows).toEqual([
      { name: 'Sales', values: [1, null, 3] },
    ])
    expect(
      seriesBlock({ ...draft, series: draft.series.slice(1) }, []),
    ).toBeNull()
  })

  test('parts lie on top of each other only when none is under zero', () => {
    const as = (...values: Array<Array<number>>) =>
      seriesBlock(
        {
          ...draft,
          as: 'stack',
          series: values.map((v, i) => ({ name: `${i}`, values: v })),
        },
        [],
      )?.as
    expect(as([1, 2, 3], [1, 1, 1])).toBe('stack')
    expect(as([1, 2, 3], [1, -1, 1])).toBe('lines')
    expect(as([1, 2, 3])).toBe('lines')
  })

  test('not everything can be a forecast', () => {
    expect(seriesBlock({ ...draft, expected: 9 }, [])?.expected).toBe(2)
  })
})

describe('from one figure to the next', () => {
  const draft = {
    kind: 'bridge' as const,
    title: 'x',
    unit: '',
    start: { label: 'Sales', value: 57 },
    steps: [
      { label: 'Making it', value: -15.2 },
      { label: 'Research', value: -4.7 },
    ],
  }

  test('what the page does not account for is named', () => {
    const { steps, end } = bridgeBlock(
      { ...draft, end: { label: 'Profit', value: 31.9 } },
      [],
    )
    expect(steps.at(-1)).toEqual({ label: '', value: -5.2, rest: true })
    expect(end.value).toBe(31.9)
  })

  test('a rounding is not a rest, and an end nobody gave is the sum', () => {
    expect(
      bridgeBlock({ ...draft, end: { label: 'Left', value: 37 } }, []).steps,
    ).toHaveLength(2)
    expect(
      bridgeBlock({ ...draft, end: { label: 'Left', value: undefined } }, [])
        .end,
    ).toEqual({ label: 'Left', value: 37.1 })
  })
})

describe('two figures of each', () => {
  test('the one it is about, by its letters or by its name', () => {
    const own = (point: { name: string; symbol: string }) =>
      dotsBlock(
        {
          kind: 'dots',
          title: 'x',
          across: 'a',
          up: 'b',
          points: [{ ...point, x: 1, y: 2 }],
        },
        [],
        about(company('NVDA')),
      ).points[0].own
    expect(own({ name: 'NVIDIA', symbol: 'nvda' })).toBe(true)
    expect(own({ name: 'NVDA', symbol: '' })).toBe(true)
    expect(own({ name: 'AMD', symbol: 'AMD' })).toBeUndefined()
  })
})

describe('what is expected', () => {
  const row = { name: 'Sales', unit: '', before: undefined, own: undefined }
  const rows = (
    ...given: Array<{ low: number; high: number; middle?: number }>
  ) =>
    rangesBlock(
      {
        kind: 'ranges',
        title: 'x',
        rows: given.map((one) => ({ ...row, middle: undefined, ...one })),
      },
      [],
    )?.rows

  test('the wrong way round is turned, and an average has to be inside', () => {
    expect(rows({ low: 70, high: 60, middle: 65 })?.[0]).toMatchObject({
      low: 60,
      high: 70,
      middle: 65,
    })
    expect(rows({ low: 60, high: 70, middle: 80 })?.[0].middle).toBeUndefined()
    expect(rows({ low: 60, high: 60 })).toBeUndefined()
  })
})

describe('a whole in tiles', () => {
  test('the largest first, with the last month of what trades here', () => {
    const { parts } = tilesBlock(
      {
        kind: 'tiles',
        title: 'x',
        unit: '%',
        parts: [
          { name: 'Apple', symbol: 'AAPL', value: 6 },
          { name: 'NVIDIA', symbol: 'NVDA', value: 8 },
          { name: 'Cash', symbol: '', value: 1 },
        ],
      },
      [],
      [
        {
          instrument: company('NVDA'),
          symbol: 'NVDA',
          candles: daily([...Array.from({ length: 31 }, () => 100), 120]),
        },
      ],
      TODAY + DAY / 2,
    )
    expect(parts.map(({ name, percent }) => [name, percent])).toEqual([
      ['NVIDIA', 20],
      ['Apple', undefined],
      ['Cash', undefined],
    ])
    expect(parts[2].symbol).toBeUndefined()
  })
})
