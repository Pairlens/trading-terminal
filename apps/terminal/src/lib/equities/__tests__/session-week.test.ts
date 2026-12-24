// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'


import { resolveSessionState, sessionLead } from '../session'
import {
  axisFraction,
  isHalfDay,
  minutesLabel,
  sessionAxis,
  sessionWeek,
} from '../session-week'
import { usHolidayOn } from '../us-holidays'
import type { MarketSessionDay } from '@pairlens/shared/instrument-types'

const ZONE = 'America/New_York'

/** New York wall time in December, as epoch milliseconds. */
const ny = (date: string, hours: number) =>
  Date.parse(`${date}T00:00:00Z`) + (hours + 5) * 3600_000

const session = (date: string, close = 16, post = 20): MarketSessionDay => ({
  date,
  openMs: ny(date, 9.5),
  closeMs: ny(date, close),
  preOpenMs: ny(date, 4),
  postCloseMs: ny(date, post),
})

// Christmas week: a half day on Thursday, nothing on Friday.
const DAYS = [
  session('2026-12-22'),
  session('2026-12-23'),
  session('2026-12-24', 13, 17),
  session('2026-12-28'),
  session('2026-12-29'),
]

describe('sessionWeek', () => {
  test('starts at the last session and names the day the market takes off', () => {
    const week = sessionWeek(DAYS, ny('2026-12-22', 21))
    expect(week.map((row) => [row.date, row.kind])).toEqual([
      ['2026-12-22', 'past'],
      ['2026-12-23', 'next'],
      ['2026-12-24', 'later'],
      ['2026-12-25', 'closed'],
      ['2026-12-28', 'later'],
    ])
  })

  test('the running session leads while it runs, extended hours included', () => {
    expect(sessionWeek(DAYS, ny('2026-12-23', 5))[0].kind).toBe('now')
    expect(sessionWeek(DAYS, ny('2026-12-23', 19))[0].kind).toBe('now')
  })

  test('a weekday past the last date the broker answered for is unknown', () => {
    const week = sessionWeek(DAYS, ny('2026-12-28', 12))
    expect(week.map((row) => row.date)).toEqual(['2026-12-28', '2026-12-29'])
  })

  test('no calendar, no week', () => {
    expect(sessionWeek([], Date.now())).toEqual([])
  })
})

describe('sessionAxis', () => {
  const axis = sessionAxis(DAYS, ZONE)!

  test('one axis, in the exchange hours, with the early close on it', () => {
    expect(axis.marks.map(minutesLabel)).toEqual([
      '4:00',
      '9:30',
      '13:00',
      '16:00',
      '20:00',
    ])
  })

  test('puts an instant where the clock on the wall says', () => {
    expect(axisFraction(axis, ny('2026-12-23', 12), ZONE)).toBeCloseTo(0.5)
    expect(axisFraction(axis, ny('2026-12-23', 2), ZONE)).toBe(0)
  })

  test('knows a short day from a full one', () => {
    expect(DAYS.map(isHalfDay)).toEqual([false, false, true, false, false])
  })
})

describe('sessionLead', () => {
  const at = (nowMs: number) =>
    sessionLead(resolveSessionState({ nowMs, clock: null, days: DAYS }), nowMs)

  test('closed counts to the auction, with the pre-market beside it', () => {
    expect(at(ny('2026-12-22', 20.5))).toEqual({
      lead: { boundary: 'open', ms: 13 * 3600_000 },
      aside: { boundary: 'preOpen', ms: 7.5 * 3600_000 },
    })
  })

  test('open counts to the close, and a half day closes early', () => {
    expect(at(ny('2026-12-24', 12))!.lead).toEqual({
      boundary: 'close',
      ms: 3600_000,
    })
  })

  test('after hours counts to its own end, then the next open', () => {
    const times = at(ny('2026-12-22', 18))!
    expect(times.lead.boundary).toBe('postClose')
    expect(times.aside!.boundary).toBe('open')
  })

  test('nothing scheduled has nothing to count to', () => {
    expect(at(ny('2026-12-30', 12))).toBeNull()
  })
})

describe('usHolidayOn', () => {
  test('names the days New York takes off in 2026 and 2027', () => {
    const named = [
      '2026-01-01',
      '2026-01-19',
      '2026-02-16',
      '2026-04-03',
      '2026-05-25',
      '2026-06-19',
      // The Fourth is a Saturday: observed the Friday before.
      '2026-07-03',
      '2026-09-07',
      '2026-11-26',
      '2026-12-25',
      '2027-03-26',
      // Christmas 2027 is a Saturday too.
      '2027-12-24',
    ].map(usHolidayOn)
    expect(named).toEqual([
      'newYear',
      'mlk',
      'presidents',
      'goodFriday',
      'memorial',
      'juneteenth',
      'independence',
      'labor',
      'thanksgiving',
      'christmas',
      'goodFriday',
      'christmas',
    ])
  })

  test('a closure it does not know stays unnamed', () => {
    // 9 January 2025: closed for a day of mourning.
    expect(usHolidayOn('2025-01-09')).toBeNull()
  })
})
