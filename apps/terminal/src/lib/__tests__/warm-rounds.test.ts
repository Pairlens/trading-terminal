// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test'
import type { DiscoverySectionId } from '@/lib/layout/workspaces/discovery-sections'
import {
  GAP_MS,
  ROUND_MS,
  SETTLE_MS,
  resetWarmRoundsForTests,
  startWarmRounds,
  warmOrder,
} from '@/lib/warm-rounds'

const ALL: Array<DiscoverySectionId> = [
  'spot',
  'stocks',
  'perp',
  'dex',
  'prediction',
  'memecoin',
  'nft',
]

let active: DiscoverySectionId
let hidden: boolean
let asked: Array<DiscoverySectionId>

function start(sections = ALL) {
  return startWarmRounds({
    sections: () => sections,
    active: () => active,
    hidden: () => hidden,
    warm: (section) => asked.push(section),
  })
}

beforeEach(() => {
  jest.useFakeTimers()
  jest.setSystemTime(1_000_000_000_000)
  resetWarmRoundsForTests()
  active = 'spot'
  hidden = false
  asked = []
})

afterEach(() => {
  jest.useRealTimers()
})

describe('the round over the other asset classes', () => {
  test('waits for the board on screen, then goes one at a time', () => {
    const stop = start()
    jest.advanceTimersByTime(SETTLE_MS - 1)
    expect(asked).toEqual([])
    jest.advanceTimersByTime(1)
    expect(asked).toEqual(['dex'])
    jest.advanceTimersByTime(GAP_MS)
    expect(asked).toEqual(['dex', 'perp'])
    stop()
  })

  test('leaves out the one on screen, also when that changes on the way', () => {
    const stop = start()
    jest.advanceTimersByTime(SETTLE_MS)
    active = 'prediction'
    jest.advanceTimersByTime(GAP_MS * 10)
    expect(asked).toEqual(['dex', 'perp', 'stocks', 'memecoin', 'spot', 'nft'])
    stop()
  })

  test('asks only for what is installed', () => {
    const stop = start(['spot', 'dex'])
    jest.advanceTimersByTime(SETTLE_MS + GAP_MS * 10)
    expect(asked).toEqual(['dex'])
    expect(warmOrder(['nft', 'perp'])).toEqual(['perp', 'nft'])
    stop()
  })

  test('comes back before the answers are thrown away', () => {
    const stop = start(['spot', 'dex'])
    jest.advanceTimersByTime(SETTLE_MS + GAP_MS + ROUND_MS)
    expect(asked).toEqual(['dex', 'dex'])
    stop()
  })

  test('does nothing in a window nobody sees', () => {
    hidden = true
    const stop = start(['spot', 'dex'])
    jest.advanceTimersByTime(ROUND_MS)
    expect(asked).toEqual([])
    hidden = false
    jest.advanceTimersByTime(10_000)
    expect(asked).toEqual(['dex'])
    stop()
  })

  test('leaving Discovery and coming back is not a new round', () => {
    start(['spot', 'dex'])()
    const stop = start(['spot', 'dex'])
    jest.advanceTimersByTime(SETTLE_MS)
    expect(asked).toEqual(['dex'])
    stop()

    const again = start(['spot', 'dex'])
    jest.advanceTimersByTime(ROUND_MS - SETTLE_MS)
    expect(asked).toEqual(['dex'])
    jest.advanceTimersByTime(SETTLE_MS * 2)
    expect(asked).toEqual(['dex', 'dex'])
    again()
  })
})
