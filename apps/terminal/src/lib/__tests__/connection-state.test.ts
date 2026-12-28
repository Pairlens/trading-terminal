// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import type { VenueLatency } from '@pairlens/market-engine/latency'
import {
  connectionState,
  isSlow,
  litBars,
  roundTripParts,
  shownRoundTrip,
} from '@/lib/connection-state'
import { formatSecondsAgo } from '@/lib/format-time'

const GOOD = {
  status: 'connected',
  pluginsReady: true,
  health: 'live',
  waiting: false,
  unavailable: false,
} as const

const latency = (over: Partial<VenueLatency>): VenueLatency => ({
  source: 'roundtrip',
  medianMs: 286,
  lastMs: 290,
  bestMs: 214,
  samples: 5,
  updatedAt: 0,
  ...over,
})

describe('connectionState', () => {
  test('is live while data arrives', () => {
    expect(connectionState(GOOD)).toBe('live')
  })

  test('what is delivered outranks what a plugin promises', () => {
    expect(connectionState({ ...GOOD, health: 'stale' })).toBe('stalled')
    expect(connectionState({ ...GOOD, health: 'degraded' })).toBe('delayed')
  })

  test('never says live before the first price', () => {
    expect(connectionState({ ...GOOD, health: 'idle', waiting: true })).toBe(
      'connecting',
    )
  })

  test('a pair the exchange does not carry is not waited for', () => {
    expect(
      connectionState({
        ...GOOD,
        health: 'idle',
        waiting: true,
        unavailable: true,
      }),
    ).toBe('nodata')
  })

  test('connectors that are still starting are not offline', () => {
    const none = { ...GOOD, status: 'disconnected' } as const
    expect(connectionState({ ...none, pluginsReady: false })).toBe('connecting')
    expect(connectionState(none)).toBe('offline')
  })
})

describe('shownRoundTrip', () => {
  test('a measured one is shown as it is', () => {
    expect(shownRoundTrip(latency({ samples: 1 }))).toEqual({
      ms: 286,
      fastestMs: 214,
      estimated: false,
    })
  })

  test('an estimate waits for a few trades and is rounded to tens', () => {
    const early = latency({ source: 'feed', medianMs: 956, samples: 2 })
    expect(shownRoundTrip(early)).toBeNull()
    expect(shownRoundTrip(latency({ source: 'feed' }))?.ms).toBe(290)
  })

  test('an estimate of nothing is no answer', () => {
    expect(shownRoundTrip(latency({ source: 'feed', medianMs: 3 }))).toBeNull()
  })
})

describe('the bars', () => {
  const bars = (ms: number) =>
    litBars('live', { ms, fastestMs: ms, estimated: false })

  test('fall with the distance', () => {
    expect([80, 286, 640, 1200].map(bars)).toEqual([4, 3, 2, 1])
  })

  test('an ocean is not a warning', () => {
    const trip = (ms: number) => ({ ms, fastestMs: ms, estimated: false })
    expect(isSlow(trip(350))).toBe(false)
    expect(isSlow(trip(401))).toBe(true)
    expect(isSlow(null)).toBe(false)
  })

  test('are full when data arrives and nothing can be measured', () => {
    expect(litBars('live', null)).toBe(4)
  })

  test('trouble outranks a fast exchange', () => {
    const fast = { ms: 40, fastestMs: 40, estimated: false }
    expect(litBars('delayed', fast)).toBe(1)
    for (const state of ['connecting', 'stalled', 'nodata', 'offline'] as const)
      expect(litBars(state, fast)).toBe(0)
  })
})

test('a round trip in words', () => {
  expect(roundTripParts(286)).toEqual({ figure: '286', unit: 'ms' })
  expect(roundTripParts(290, true)).toEqual({ figure: '~290', unit: 'ms' })
  expect(roundTripParts(1240)).toEqual({ figure: '1.2', unit: 's' })
})

test('how long ago, counting', () => {
  expect(formatSecondsAgo(400, 'en')).toBe('now')
  expect(formatSecondsAgo(-50, 'en')).toBe('now')
  expect(formatSecondsAgo(8_900, 'en')).toBe('8 seconds ago')
  expect(formatSecondsAgo(130_000, 'en')).toBe('2 minutes ago')
})
