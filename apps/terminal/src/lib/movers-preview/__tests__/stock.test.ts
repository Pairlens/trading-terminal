// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  average,
  earlierDay,
  followsOf,
  isAbout,
  isOver,
  judgeStock,
  lastSession,
  shortCompanyName,
  stockDays,
} from '../stock'
import type { Candle } from '@pairlens/shared/types'

const candle = (ts: number, close: number, volume = 1): Candle => ({
  ts,
  open: close,
  high: close,
  low: close,
  close,
  volume,
})
/** In winter New York is five hours behind. */
const at = (day: string, time: string) => Date.parse(`${day}T${time}:00-05:00`)

describe('judgeStock', () => {
  const day = { change: 1, follows: null, marketChange: 0.8, reportsIn: null }

  test('a report within two days comes before everything', () => {
    expect(judgeStock({ ...day, reportsIn: 0 })).toBe('reports')
    expect(judgeStock({ ...day, reportsIn: 2 })).toBe('reports')
    expect(judgeStock({ ...day, reportsIn: 3 })).toBe('with')
    expect(judgeStock({ ...day, reportsIn: -1 })).toBe('with')
  })

  test('against the market, with it, more and less', () => {
    expect(judgeStock({ ...day, change: -1.6 })).toBe('against')
    expect(judgeStock({ ...day, change: 4 })).toBe('more')
    expect(judgeStock({ ...day, change: 0.2 })).toBe('less')
    expect(judgeStock({ ...day, change: -4, marketChange: -1 })).toBe('more')
  })

  test('a fund of one thing follows that thing', () => {
    expect(followsOf('IBIT')).toBe('bitcoin')
    expect(followsOf('NVDA')).toBeNull()
    expect(judgeStock({ ...day, follows: 'bitcoin' })).toBe('follows')
  })

  test('says nothing about a market nobody priced', () => {
    expect(judgeStock({ ...day, marketChange: null })).toBe('alone')
  })
})

describe('the last session', () => {
  const candles = [
    candle(at('2026-12-23', '15:55'), 1),
    candle(at('2026-12-24', '09:25'), 2),
    candle(at('2026-12-24', '09:30'), 3),
    candle(at('2026-12-24', '12:55'), 4),
    candle(at('2026-12-24', '16:05'), 5),
  ]

  test('from bell to bell, of one day', () => {
    expect(lastSession(candles)).toEqual([3, 4])
    expect(lastSession([])).toEqual([])
  })

  test('says which day it was when that is not today', () => {
    const [day] = candles.slice(-1)
    expect(earlierDay(day, at('2026-12-28', '08:00'), 'en')).toBe('Thursday')
    expect(earlierDay(day, at('2026-12-24', '20:00'), 'en')).toBeNull()
  })

  test('a day is over at the close, not before', () => {
    const [day] = candles.slice(-1)
    expect(isOver(day, at('2026-12-24', '15:00'))).toBe(false)
    expect(isOver(day, at('2026-12-24', '16:00'))).toBe(true)
    expect(isOver(day, at('2026-12-28', '10:00'))).toBe(true)
  })
})

describe('stockDays', () => {
  const days = Array.from({ length: 30 }, (_, i) =>
    candle(i, 100 + i, i === 29 ? 300 : 100),
  )

  test('counts sessions, and volume against the twenty before', () => {
    const read = stockDays(days, 130)
    expect(read.before).toBe(128)
    expect(read.week).toBeCloseTo((130 / 124 - 1) * 100)
    expect(read.month).toBeCloseTo((130 / 108 - 1) * 100)
    expect(read.times).toBe(3)
  })

  test('a stock of last week has no month', () => {
    expect(stockDays(days.slice(-8), 130).month).toBeNull()
    expect(stockDays(days.slice(-1), 130).times).toBeNull()
  })
})

describe('names', () => {
  test('as people say them', () => {
    expect(shortCompanyName('Micron Technology Inc')).toBe('Micron')
    expect(shortCompanyName('Walt Disney Company')).toBe('Walt Disney')
    expect(shortCompanyName('Alphabet Inc. Class A')).toBe('Alphabet')
    expect(shortCompanyName('The')).toBe('The')
  })

  test('a story is about a company its title names', () => {
    expect(isAbout('Intel cuts 200 jobs', 'INTC', 'Intel')).toBe(true)
    expect(isAbout('Why INTC fell', 'INTC', 'Intel')).toBe(true)
    expect(isAbout('Intelligent bets for 2027', 'INTC', 'Intel')).toBe(false)
    expect(isAbout('A new F for Detroit', 'F', 'Ford')).toBe(false)
  })
})

test('average asks for three', () => {
  expect(average([1, 2])).toBeNull()
  expect(average([1, 2, 6])).toBe(3)
})
