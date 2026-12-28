// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What can be done with a report once it is there. */
import { beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '../../security/vault/__tests__/test-globals'
import { DAY, TODAY, coin, daily, entryOf } from './fixtures'
import type { ChartServiceHandle } from '@/lib/assistant-core/chart-service'
import type { ChartBlock } from '../report'
import type { ResearchLive } from '../live'

const storage = installBrowserGlobals()

const { drawingsOf, putOnChart } = await import('../on-chart')
const { boardOf, chartable } = await import('../board')
const { researchNews } = await import('../news')
const { figuresOf, progressOf } = await import('../live')
const { loadDrawingsForKey, saveDrawingsForKey } =
  await import('@/lib/saved-drawings')

const { ref } = coin('SOL')
const block: ChartBlock = {
  kind: 'chart',
  frame: '1d',
  bars: [
    [TODAY - DAY, 1, 1, 1, 1, 1],
    [TODAY, 1, 1, 1, 1, 1],
  ],
  top: 72,
  bottom: 55,
  labels: { above: '', inside: '', below: '' },
  above: '',
  below: '',
  onDay: '',
  averages: [],
  joined: [],
  volume: false,
}

beforeEach(() => storage.clear())

describe('its box on the real chart', () => {
  const drawings = drawingsOf('r-1', block, TODAY + 14 * DAY)

  test('goes from the last bar to the last day it holds', () => {
    expect(drawings).toHaveLength(1)
    expect(drawings[0]).toMatchObject({
      type: 'rectangle',
      points: [
        { ts: TODAY, price: 72 },
        { ts: TODAY + 14 * DAY, price: 55 },
      ],
    })
    const joined = [
      { at: 1, price: 50 },
      { at: 2, price: 52 },
    ]
    expect(drawingsOf('r-1', { ...block, joined }, 1)).toHaveLength(2)
  })

  test('is there once, next to what somebody drew', () => {
    const own = { ...drawings[0], id: 'mine' }
    saveDrawingsForKey('okx:SOL-USDT', [own])
    putOnChart(ref, drawings, null)
    putOnChart(ref, drawings, null)
    expect(loadDrawingsForKey('okx:SOL-USDT').map(({ id }) => id)).toEqual([
      'mine',
      drawings[0].id,
    ])
  })

  test('a chart that is on the screen is told, not written behind its back', () => {
    const told: Array<string> = []
    const chart = {
      market: 'okx',
      pair: 'SOL-USDT',
      chartRef: {
        current: {
          executeCommand: ({ type }: { type: string }) => told.push(type),
        },
      },
    } as unknown as ChartServiceHandle
    putOnChart(ref, drawings, chart)
    expect(told).toEqual(['removeDrawing', 'addDrawing'])
    expect(loadDrawingsForKey('okx:SOL-USDT')).toEqual([])
    // Another pair on the screen is another chart.
    putOnChart(ref, drawings, { ...chart, pair: 'ETH-USDT' })
    expect(loadDrawingsForKey('okx:SOL-USDT')).toHaveLength(1)
  })
})

test('a board has a chart for each, in full columns', () => {
  const members = ['A', 'B', 'C', 'D', 'E'].map((symbol) => coin(symbol))
  const { columns } = boardOf(members)
  expect(columns.map(({ cells }) => cells.length)).toEqual([2, 2, 1])
  for (const { cells } of columns)
    expect(
      cells.reduce((sum, { heightPercent }) => sum + heightPercent, 0),
    ).toBeCloseTo(100)
  const event = { ref: { ...ref, cls: 'prediction' as const }, name: 'Fed' }
  expect(chartable([event, members[0]])).toEqual([members[0]])
})

test('news is what nobody has seen yet, the newest first', () => {
  const out = { at: TODAY + 5, by: 'day' } as const
  const news = researchNews([
    entryOf({ id: 'new', finishedAt: TODAY + 1 }),
    entryOf({ id: 'read', readAt: 1 }),
    entryOf({ id: 'out', readAt: 1, out }),
    entryOf({ id: 'out-seen', readAt: 1, out, outSeen: true }),
    entryOf({ id: 'out-answered', readAt: 1, out, next: 'again' }),
    entryOf({ id: 'again', origin: 'again', finishedAt: TODAY + 9 }),
    entryOf({ id: 'failed', status: 'failed', finishedAt: undefined }),
    entryOf({ id: 'working', status: 'working' }),
  ])
  expect(news.map(({ kind, entry }) => [entry.id, kind])).toEqual([
    ['again', 'changed'],
    ['out', 'out'],
    ['new', 'done'],
    ['failed', 'failed'],
  ])
})

describe('while it works', () => {
  test('three figures at most, the ones that fit what was asked', () => {
    const candles = daily(Array.from({ length: 60 }, (_, i) => 100 + i))
    const { ask } = entryOf()
    const evidence = { name: 'SOL', facts: [], news: [] }
    const kinds = (more: object, about = ask) =>
      figuresOf({ ...evidence, ...more }, about).map(({ kind }) => kind)
    const charts = [{ pair: 'SOL-USDT', frame: '1d' as const, candles }]
    expect(kinds({ charts })).toEqual(['price', 'range', 'high'])
    expect(kinds({ charts, numbersAt: TODAY })).toEqual([
      'price',
      'numbers',
      'range',
    ])
    expect(kinds({})).toEqual([])
    const others = ['A', 'B'].map((name) => ({
      instrument: coin(name),
      candles,
    }))
    expect(
      kinds(
        { others },
        { ...ask, about: { kind: 'group', name: 'Mine', members: [] } },
      ),
    ).toEqual(['best', 'worst'])
  })

  test('it is never done before it is done', () => {
    const live: ResearchLive = {
      startedAt: 0,
      minutes: 4,
      step: 'reading',
      figures: [],
      lines: [],
      pages: [],
      errands: [],
      notes: [],
      thought: null,
      draft: null,
    }
    const minute = 60_000
    const hours = 60 * minute * 5
    const writing = { ...live, step: 'writing' as const }
    expect(progressOf({ ...live, startedAt: null }, hours)).toBe(0)
    expect(progressOf(live, hours)).toBeCloseTo(0.25)
    expect(progressOf(writing, 1)).toBe(0.6)
    expect(progressOf(writing, hours)).toBeCloseTo(0.97)
    // It goes on for as long as it takes, only slower.
    const late = [3, 4, 5, 6].map((at) => progressOf(writing, at * minute))
    expect(late).toEqual([...late].sort((a, b) => a - b))
    expect(new Set(late).size).toBe(late.length)
  })
})
