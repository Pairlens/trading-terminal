// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A board that refreshes every minute meets a refusal sooner or later. It must
 * keep the odds it has, and must not keep them for so long that they turn into
 * the stale odds the refresh exists to prevent.
 */
import { describe, expect, test } from 'bun:test'

import { holdLastAnswers } from '../use-prediction-events'
import type { PredictionVenueResult } from '../use-prediction-events'

const NOW = 1_800_000_000_000
const MINUTE = 60_000

const answered = (
  market: string,
  fetchedAt: number,
): PredictionVenueResult => ({
  market,
  label: market,
  events: [{ id: 'e1', market, title: 'Will it?', markets: [] }],
  error: null,
  desktopOnly: false,
  fetchedAt,
})

const refused = (market: string): PredictionVenueResult => ({
  market,
  label: market,
  events: [],
  error: '429 Too Many Requests',
  desktopOnly: false,
})

describe('holdLastAnswers', () => {
  test('one refusal keeps that venue as it was and lets the other move on', () => {
    const before = [
      answered('kalshi', NOW - MINUTE),
      answered('polymarket', NOW - MINUTE),
    ]
    const fresh = answered('polymarket', NOW)
    const held = holdLastAnswers([refused('kalshi'), fresh], before, NOW)
    expect(held).toEqual([before[0], fresh])
  })

  test('a venue that keeps refusing says so after a few minutes', () => {
    // Held results keep the instant the venue really answered, so holding one
    // over and over cannot stretch the limit.
    let board = [answered('kalshi', NOW)]
    for (let minute = 1; minute <= 5; minute++) {
      board = holdLastAnswers([refused('kalshi')], board, NOW + minute * MINUTE)
      expect(board[0].error === null).toBe(minute < 5)
    }
  })

  test('a first refusal is shown as one', () => {
    const next = [refused('kalshi')]
    expect(holdLastAnswers(next, undefined, NOW)).toEqual(next)
  })
})
