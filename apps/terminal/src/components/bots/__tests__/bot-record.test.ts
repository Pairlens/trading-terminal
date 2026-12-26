// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { pictureTrades, recordSpan, recordTimeframe } from '../bot-record'
import { guardsUsed, stoppedBy } from '../bot-settings'
import type { BotRunState, BotTrade } from '@/stores/bot-runs-store'
import { emptyRunState } from '@/stores/bot-runs-store'

const HOUR = 3_600_000
const NOW = Date.UTC(2026, 11, 24, 12)

const trade = (over: Partial<BotTrade>): BotTrade => ({
  id: 't1',
  direction: 'long',
  entryTs: NOW - 10 * HOUR,
  entryPrice: 100,
  exitTs: NOW - 5 * HOUR,
  exitPrice: 110,
  quantity: 1,
  pnl: 9.8,
  pnlPercent: 9.8,
  exitReason: 'signal-exit',
  mode: 'paper',
  ...over,
})
const run = (over: Partial<BotRunState> = {}): BotRunState => ({
  ...emptyRunState('b1'),
  ...over,
})

describe('recordSpan', () => {
  test('a bot that never traded shows the recent price', () => {
    const [from, to] = recordSpan(run(), '1h', NOW)
    expect(to).toBe(NOW)
    expect(from).toBe(NOW - 120 * HOUR)
  })

  test('ends where a stopped bot stopped looking, not today', () => {
    const last = NOW - 300 * HOUR
    const [, to] = recordSpan(
      run({
        lastBarTs: last,
        trades: [trade({ entryTs: last - 9 * HOUR, exitTs: last - 2 * HOUR })],
      }),
      '1h',
      NOW,
    )
    expect(to).toBe(last + HOUR)
  })

  test('runs to now while a position is still open', () => {
    const [from, to] = recordSpan(
      run({
        lastBarTs: NOW - 300 * HOUR,
        position: {
          side: 'long',
          quantity: 1,
          entryPrice: 100,
          entryTs: NOW - 400 * HOUR,
          extremePrice: 100,
          barsHeld: 3,
        },
        trades: [trade({ entryTs: NOW - 400 * HOUR, exitTs: null })],
      }),
      '1h',
      NOW,
    )
    expect(to).toBe(NOW)
    expect(from).toBeLessThan(NOW - 400 * HOUR)
  })
})

test('a record too long for its own candles takes longer ones', () => {
  const offered = ['1m', '5m', '15m', '1h', '4h', '1d']
  const year: [number, number] = [NOW - 365 * 24 * HOUR, NOW]
  expect(recordTimeframe([NOW - 100 * HOUR, NOW], '1h', offered)).toBe('1h')
  expect(recordTimeframe(year, '1m', offered)).toBe('1d')
  // A venue with nothing longer keeps what it has.
  expect(recordTimeframe(year, '1h', ['1h'])).toBe('1h')
})

test('an open trade is drawn to the edge at its last price', () => {
  const [open, closed] = pictureTrades(
    run({
      lastPrice: 95,
      unrealizedPnl: -5,
      // The store keeps the newest first; the picture wants the oldest first.
      trades: [
        trade({ id: 'new' }),
        trade({ id: 'old', exitTs: null, exitPrice: null, pnl: null }),
      ],
    }),
    NOW,
  )
  expect(open).toMatchObject({
    id: 'old',
    to: NOW,
    exit: 95,
    pnl: -5,
    kind: 'open',
  })
  expect(closed).toMatchObject({ id: 'new', kind: 'closed', pnl: 9.8 })
})

describe('limits', () => {
  const guards = { maxDailyLossPercent: 0.05, maxConsecutiveLosses: 3 }
  const state = {
    realizedToday: -30,
    dayStartEquity: 1000,
    tradesToday: 4,
    consecutiveLosses: 2,
    lastLossBarIndex: 1,
  }

  test('says how much of each is gone today', () => {
    expect(guardsUsed(run({ guards: state, lastBarTs: NOW }), NOW)).toEqual({
      maxDailyLossPercent: 3,
      maxTradesPerDay: 4,
      maxConsecutiveLosses: 2,
      maxPositionQuote: 0,
    })
  })

  test("yesterday's count is not today's, but a losing streak is", () => {
    const used = guardsUsed(
      run({ guards: state, lastBarTs: NOW - 24 * HOUR }),
      NOW,
    )
    expect(used.maxDailyLossPercent).toBe(0)
    expect(used.maxTradesPerDay).toBe(0)
    expect(used.maxConsecutiveLosses).toBe(2)
  })

  test('names the limit that stopped it, and only while it is stopped', () => {
    const over = { ...state, realizedToday: -60 }
    expect(stoppedBy({ guards }, run({ status: 'halted', guards: over }))).toBe(
      'maxDailyLossPercent',
    )
    expect(
      stoppedBy(
        { guards },
        run({ status: 'halted', guards: { ...state, consecutiveLosses: 3 } }),
      ),
    ).toBe('maxConsecutiveLosses')
    expect(
      stoppedBy({ guards }, run({ status: 'running', guards: over })),
    ).toBeNull()
  })
})
