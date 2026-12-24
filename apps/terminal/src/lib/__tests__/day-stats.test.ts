// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { summarizeDay } from '../day-stats'

const HOUR = 60 * 60_000
const NOW = 1_800_000_000_000

const bar = (hoursAgo: number, close: number, volume = 1) => ({
  ts: NOW - hoursAgo * HOUR,
  open: close - 1,
  high: close + 2,
  low: close - 2,
  close,
  volume,
})

describe('summarizeDay', () => {
  test('reads the day from its bars whatever order they come in', () => {
    const day = summarizeDay([bar(1, 110), bar(23, 100), bar(12, 120)], NOW)
    expect(day).toEqual({
      open: 99,
      high: 122,
      low: 98,
      close: 110,
      quoteVolume: 330,
    })
  })

  test('leaves out bars older than a day', () => {
    // A stock's last bars reach back over a weekend.
    const day = summarizeDay([bar(70, 500), bar(2, 100)], NOW)
    expect(day?.high).toBe(102)
    expect(day?.quoteVolume).toBe(100)
  })

  test('is null when nothing traded in the last day', () => {
    expect(summarizeDay([bar(30, 100)], NOW)).toBeNull()
    expect(summarizeDay([], NOW)).toBeNull()
  })
})
