// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { flattenBoardEvents } from '../board'
import { eventsIn } from '../venue-events'
import type {
  PredictionEventSummary,
  PredictionEventsResponse,
} from '@pairlens/shared/instrument-types'

const event = (id: string, category: string): PredictionEventSummary => ({
  id,
  market: 'kalshi',
  title: id,
  category,
  markets: [],
})

const answer = (
  ...events: Array<PredictionEventSummary>
): PredictionEventsResponse => ({ market: 'kalshi', events, ts: 0 })

describe('eventsIn', () => {
  test('an event the venue lists twice is on the board once', () => {
    const spacex = event('KXSPACEX', 'Tech & Science')
    const events = eventsIn(
      answer(spacex, event('KXGTA6', 'Culture'), { ...spacex }),
    )
    expect(events.map((e) => e.id)).toEqual(['KXSPACEX', 'KXGTA6'])

    const venue = {
      market: 'kalshi',
      label: 'Kalshi',
      events,
      error: null,
      desktopOnly: false,
    }
    const keys = flattenBoardEvents([venue], { category: null, query: '' }).map(
      (row) => row.key,
    )
    expect(new Set(keys).size).toBe(keys.length)
  })

  test('an answer without a list is no events', () => {
    expect(eventsIn(undefined)).toEqual([])
    expect(eventsIn(null)).toEqual([])
    expect(eventsIn({} as PredictionEventsResponse)).toEqual([])
  })
})
