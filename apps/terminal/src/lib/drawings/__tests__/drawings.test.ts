// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The words, the levels, the reach and the order of a drawing. */
import { describe, expect, test } from 'bun:test'
import { createDrawing } from '@pairlens/fast-financial-charts/drawings'

import { CANDLES_ROW, layersFrom, moveRow, rowsOf } from '../rows'
import {
  levelsOf,
  priceOfLevel,
  reachOf,
  reachPatch,
  toggleLevel,
} from '../style-of'
import { isByAssistant, nameOf, newAssistantId, whatOf } from '../words'
import { commandForWords, wordsOf } from '../write'
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'
import type { TFunction } from 'i18next'

const HOUR = 3_600_000
const at = (hours: number, price: number) => ({ ts: hours * HOUR, price })
const two = [at(0, 100), at(5, 80)]
const make = (
  type: Parameters<typeof createDrawing>[0],
  more: Record<string, unknown> = {},
  points = two,
): DrawingObject => createDrawing(type, points, more)

describe('writing in a drawing', () => {
  const text = make('text', { id: 'a', content: 'Text' })
  const line = make('hline', { id: 'b', label: 'High' })

  test('a new note begins empty, an old one with what it says', () => {
    expect(wordsOf(text, true)).toBe('')
    expect(wordsOf(text, false)).toBe('Text')
    expect(wordsOf(line, false)).toBe('High')
    expect(wordsOf(make('hline'), false)).toBe('')
  })

  test('words are kept, without the spaces around them', () => {
    expect(commandForWords(text, '', ' Third try ')).toEqual({
      type: 'updateDrawing',
      payload: { id: 'a', patch: { content: 'Third try' } },
    })
    expect(commandForWords(line, 'High', 'Low')).toEqual({
      type: 'updateDrawing',
      payload: { id: 'b', patch: { label: 'Low' } },
    })
  })

  test('a note without words goes, a line only loses its name', () => {
    expect(commandForWords(text, '', '  ')).toEqual({
      type: 'removeDrawing',
      payload: { id: 'a' },
    })
    expect(commandForWords(line, 'High', '')).toEqual({
      type: 'updateDrawing',
      payload: { id: 'b', patch: { label: undefined } },
    })
  })

  test('the same words are no change', () => {
    expect(commandForWords(text, 'Text', 'Text')).toBeNull()
    expect(commandForWords(make('hline'), '', '')).toBeNull()
  })
})

describe('the list', () => {
  const drawings = [
    make('line', { id: 'back', behindSeries: true }),
    make('line', { id: 'low' }),
    make('line', { id: 'top' }),
  ]

  test('has what is in front on top, and the candles in between', () => {
    const rows = rowsOf(drawings)
    expect(rows).toEqual(['top', 'low', CANDLES_ROW, 'back'])
    expect(layersFrom(rows)).toEqual({
      inFront: ['low', 'top'],
      behind: ['back'],
    })
  })

  test('a row that passes the candles goes behind them', () => {
    const rows = moveRow(rowsOf(drawings), 0, 2)
    expect(rows).toEqual(['low', CANDLES_ROW, 'top', 'back'])
    expect(layersFrom(rows).behind).toEqual(['back', 'top'])
  })

  test('the candles can be taken up as well', () => {
    const rows = moveRow(rowsOf(drawings), 2, 0)
    expect(layersFrom(rows)).toEqual({
      inFront: [],
      behind: ['back', 'low', 'top'],
    })
  })
})

describe('the levels', () => {
  const fib = make('fibonacci') as Extract<DrawingObject, { type: 'fibonacci' }>

  test('are counted from the end the drawing says', () => {
    const [start, end] = fib.points
    expect(priceOfLevel({ ...fib, zeroAt: 'end' }, 0)).toBe(end.price)
    expect(priceOfLevel({ ...fib, zeroAt: 'end' }, 1)).toBe(start.price)
    // What somebody drew with an older version keeps its numbers.
    expect(priceOfLevel({ ...fib, zeroAt: undefined }, 0)).toBe(start.price)
    expect(priceOfLevel({ ...fib, zeroAt: 'end' }, 0.5)).toBe(90)
  })

  test('go off and on in their place, and two always stay', () => {
    expect(toggleLevel([0, 0.5, 1], 0.5)).toEqual([0, 1])
    expect(toggleLevel([0, 1], 0.5)).toEqual([0, 0.5, 1])
    expect(toggleLevel([0, 1], 1)).toEqual([0, 1])
    expect(levelsOf({ ...fib, levels: [0, 1] })).toEqual([0, 1])
  })
})

test('a line, a ray and an extended line turn into each other', () => {
  for (const [type, reach] of [
    ['line', 'none'],
    ['ray', 'right'],
    ['xline', 'both'],
  ] as const) {
    expect(reachOf(make(type))).toBe(reach)
    expect(reachPatch(reach).type).toBe(type)
  }
  expect(reachOf(make('hline'))).toBeNull()
})

describe('its name and what it says', () => {
  const t = ((key: string, more?: Record<string, unknown>) =>
    more ? `${key} ${Object.values(more).join(' ')}` : key) as TFunction
  const say = { price: (value: number) => `$${value}`, language: 'en' }

  test('the name it was given comes before what it is', () => {
    expect(nameOf(make('hline', { label: 'High' }), t)).toBe('High')
    expect(nameOf(make('text', { content: 'Try' }), t)).toBe('“Try”')
    expect(nameOf(make('path', { preset: 'star' }), t)).toBe(
      'chart.drawing.star',
    )
  })

  test('prices from the lower one to the higher one', () => {
    expect(whatOf(make('line'), t, say)).toBe(
      'chart.drawing.list.between $80 $100',
    )
    expect(whatOf(make('hline'), t, say)).toBe('chart.drawing.list.at $100')
  })

  test('a plan says what can be won for what can be lost', () => {
    const plan = make('long-position', { stop: 90 }, [at(0, 100), at(5, 125)])
    expect(whatOf(plan, t, say)).toBe('chart.drawing.list.position 2.5 $100')
  })

  test('one of the assistant says whose it is', () => {
    const its = make('line', { id: newAssistantId() })
    expect(isByAssistant(its)).toBe(true)
    expect(whatOf(its, t, say)).toBe('chart.drawing.list.byAssistant')
    expect(isByAssistant(make('line'))).toBe(false)
  })
})
