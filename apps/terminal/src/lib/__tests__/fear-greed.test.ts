// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import type { FearGreedResponse } from '@pairlens/shared/instrument-types'
import {
  FEAR_GREED_DAYS,
  classificationKey,
  fearGreedDays,
} from '@/lib/fear-greed'

const DAY = 86_400

function answer(count: number): FearGreedResponse {
  // Newest first, the way the provider sends it.
  const historical = Array.from({ length: count }, (_, i) => ({
    value: i % 100,
    valueClassification: 'Fear',
    timestamp: String(1_700_000_000 - i * DAY),
  }))
  return { latest: historical[0], historical } as FearGreedResponse
}

describe('fearGreedDays', () => {
  test('oldest first, today last, in milliseconds', () => {
    const days = fearGreedDays(answer(3))
    expect(days.map((day) => day.value)).toEqual([2, 1, 0])
    expect(days.at(-1)!.at).toBe(1_700_000_000_000)
  })

  test('never more than the panel draws, and it is the newest that stay', () => {
    const days = fearGreedDays(answer(200))
    expect(days).toHaveLength(FEAR_GREED_DAYS)
    expect(days.at(-1)!.value).toBe(0)
  })

  test('an ISO date is a date too', () => {
    const data = answer(1)
    data.latest.timestamp = '2026-12-24T00:00:00Z'
    expect(fearGreedDays(data)[0].at).toBe(Date.UTC(2026, 11, 24))
  })

  test('the live reading is today, after the last closed day', () => {
    const data = {
      latest: { value: 11, valueClassification: 'Extreme fear' },
      historical: [
        {
          value: 9,
          valueClassification: 'Extreme fear',
          timestamp: String(Date.UTC(2026, 11, 23) / 1000),
        },
      ],
      fetchedAt: '2026-12-24T16:32:41.449Z',
    } as FearGreedResponse
    const days = fearGreedDays(data)
    expect(days.map((day) => day.value)).toEqual([9, 11])
    expect(days[1].at).toBe(Date.UTC(2026, 11, 24))
  })

  test('once today is in the history, the live reading takes its place', () => {
    const data = {
      latest: { value: 12, valueClassification: 'Extreme fear' },
      historical: [
        {
          value: 9,
          valueClassification: 'Extreme fear',
          timestamp: String(Date.UTC(2026, 11, 24) / 1000),
        },
      ],
      fetchedAt: '2026-12-24T16:32:41.449Z',
    } as FearGreedResponse
    expect(fearGreedDays(data).map((day) => day.value)).toEqual([12])
  })

  test('no answer, no days', () => {
    expect(fearGreedDays(undefined)).toEqual([])
  })
})

describe('classificationKey', () => {
  test('the index words map onto the catalog', () => {
    expect(classificationKey('Extreme Fear')).toBe(
      'fearGreed.classification.extremeFear',
    )
    expect(classificationKey('greed')).toBe('fearGreed.classification.greed')
  })
})
