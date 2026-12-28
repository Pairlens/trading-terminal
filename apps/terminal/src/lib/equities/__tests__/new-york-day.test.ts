// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { calendarDayKind, daysBetween, newYorkDay } from '../new-york-day'

describe('newYorkDay', () => {
  it('stays on the day until midnight in New York, winter and summer', () => {
    // UTC is a day ahead from 19:00 in winter and from 20:00 in summer.
    expect(newYorkDay(Date.parse('2026-12-28T03:46:00Z'))).toBe('2026-12-27')
    expect(newYorkDay(Date.parse('2026-12-28T04:59:59Z'))).toBe('2026-12-27')
    expect(newYorkDay(Date.parse('2026-12-28T05:00:00Z'))).toBe('2026-12-28')
    expect(newYorkDay(Date.parse('2026-08-18T03:59:59Z'))).toBe('2026-08-17')
    expect(newYorkDay(Date.parse('2026-08-18T04:00:00Z'))).toBe('2026-08-18')
  })

  it('crosses a year', () => {
    expect(newYorkDay(Date.parse('2027-01-01T02:00:00Z'))).toBe('2026-12-31')
  })
})

describe('daysBetween', () => {
  it('counts dates, also over a change of the clocks', () => {
    expect(daysBetween('2026-12-27', '2026-12-28')).toBe(1)
    expect(daysBetween('2026-10-31', '2026-11-02')).toBe(2)
    expect(daysBetween('2026-08-17', '2026-08-16')).toBe(-1)
  })
})

describe('calendarDayKind', () => {
  it('names today and tomorrow, and only those', () => {
    expect(calendarDayKind('2026-08-17', '2026-08-17')).toBe('today')
    expect(calendarDayKind('2026-08-18', '2026-08-17')).toBe('tomorrow')
    expect(calendarDayKind('2026-08-19', '2026-08-17')).toBe('later')
    expect(calendarDayKind('2026-08-16', '2026-08-17')).toBe('past')
  })

  it('crosses a month and a year without inventing a day', () => {
    expect(calendarDayKind('2026-09-01', '2026-08-31')).toBe('tomorrow')
    expect(calendarDayKind('2027-01-01', '2026-12-31')).toBe('tomorrow')
  })
})
