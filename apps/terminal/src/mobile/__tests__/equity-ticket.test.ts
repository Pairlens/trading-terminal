// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { equityTicketPolicy } from '../lib/equity-ticket'
import type { MobileOrderType } from '../lib/order-draft-store'
import type { MarketSessionDay } from '@pairlens/shared/instrument-types'
import type { SessionPhase } from '@/lib/equities/session'
import { resolveSessionState } from '@/lib/equities/session'

// NYSE equities, December 2026. Extended bounds model a calendar that
// publishes them. The separate 24/5 overnight service is outside this feed.
// https://www.nyse.com/trade/hours-calendars
// https://docs.alpaca.markets/us/docs/245-trading
const eve: MarketSessionDay = {
  date: '2026-12-24',
  preOpenMs: Date.parse('2026-12-24T09:00:00Z'),
  openMs: Date.parse('2026-12-24T14:30:00Z'),
  closeMs: Date.parse('2026-12-24T18:00:00Z'),
  postCloseMs: Date.parse('2026-12-24T22:00:00Z'),
}
const monday: MarketSessionDay = {
  date: '2026-12-28',
  preOpenMs: Date.parse('2026-12-28T09:00:00Z'),
  openMs: Date.parse('2026-12-28T14:30:00Z'),
  closeMs: Date.parse('2026-12-28T21:00:00Z'),
  postCloseMs: Date.parse('2026-12-29T01:00:00Z'),
}

function sessionAt(instant: string, days = [eve, monday]) {
  return resolveSessionState({ nowMs: Date.parse(instant), clock: null, days })
}

function ticket(
  sessionPhase: SessionPhase | null,
  orderType: MobileOrderType,
  extendedHoursChoice: boolean | null = null,
) {
  return equityTicketPolicy({
    isEquities: true,
    sessionPhase,
    orderType,
    extendedHoursChoice,
  })
}

describe('mobile stock ticket at Christmas 2026', () => {
  test.each([
    // At 13:00 ET on Thursday the regular session is already over.
    ['2026-12-24T17:59:59.999Z', 'rth', false, false],
    ['2026-12-24T18:00:00Z', 'post', true, true],
    ['2026-12-24T21:59:59.999Z', 'post', true, true],
    ['2026-12-24T22:00:00Z', 'closed', true, false],
    ['2026-12-25T01:00:00Z', 'closed', true, false],
    ['2026-12-25T14:30:00Z', 'closed', true, false],
    ['2026-12-25T19:00:00Z', 'closed', true, false],
    ['2026-12-26T17:00:00Z', 'closed', true, false],
    // Monday's pre-market starts at 04:00 ET, regular trading at 09:30.
    ['2026-12-28T09:00:00Z', 'pre', true, true],
    ['2026-12-28T14:29:59.999Z', 'pre', true, true],
    ['2026-12-28T14:30:00Z', 'rth', false, false],
    ['2026-12-28T20:59:59.999Z', 'rth', false, false],
    ['2026-12-28T21:00:00Z', 'post', true, true],
  ] as const)('%s resolves to %s', (instant, expected, restricted, routed) => {
    const { phase } = sessionAt(instant)
    expect(phase).toBe(expected)
    for (const type of ['market', 'stop'] as const) {
      expect(ticket(phase, type)).toEqual({
        outsideRegularHours: restricted,
        needsLimit: restricted,
        extendedHoursEligible: false,
        extendedHours: false,
      })
    }
    expect(ticket(phase, 'limit')).toEqual({
      outsideRegularHours: restricted,
      needsLimit: false,
      extendedHoursEligible: true,
      extendedHours: routed,
    })
  })

  test('the missing holiday and weekend lead to the next published session', () => {
    expect(sessionAt('2026-12-25T17:00:00Z')).toMatchObject({
      day: null,
      nextDay: monday,
      nextBoundary: 'preOpen',
      nextBoundaryMs: monday.preOpenMs,
    })
  })

  test('a calendar without extended bounds never invents after-hours', () => {
    const { phase, nextBoundaryMs } = sessionAt(
      '2026-12-24T18:00:00Z',
      [eve, monday].map(({ date, openMs, closeMs }) => ({
        date,
        openMs,
        closeMs,
      })),
    )
    expect(phase).toBe('closed')
    expect(nextBoundaryMs).toBe(monday.openMs)
    expect(ticket(phase, 'market').needsLimit).toBe(true)
    expect(ticket(phase, 'limit').extendedHours).toBe(false)
  })
})

describe('mobile session safeguards', () => {
  test('an unknown phase leaves the draft alone', () => {
    expect(ticket(null, 'market').needsLimit).toBe(false)
    expect(ticket(null, 'stop').outsideRegularHours).toBe(false)
    expect(ticket(null, 'limit').extendedHours).toBe(false)
  })

  test('the trader can override routing only for a stock limit', () => {
    expect(ticket('pre', 'limit', false).extendedHours).toBe(false)
    expect(ticket('post', 'limit', false).extendedHours).toBe(false)
    expect(ticket('rth', 'limit', true).extendedHours).toBe(true)
    expect(ticket('closed', 'market', true).extendedHours).toBe(false)
    expect(ticket('post', 'stop', true).extendedHours).toBe(false)
  })

  test('cached stock data cannot change another market or enable routing', () => {
    for (const sessionPhase of [
      'pre',
      'post',
      'closed',
      'rth',
      null,
    ] as const) {
      for (const orderType of ['market', 'limit', 'stop'] as const) {
        expect(
          equityTicketPolicy({
            isEquities: false,
            sessionPhase,
            orderType,
            extendedHoursChoice: true,
          }),
        ).toEqual({
          outsideRegularHours: false,
          needsLimit: false,
          extendedHoursEligible: false,
          extendedHours: false,
        })
      }
    }
  })
})
