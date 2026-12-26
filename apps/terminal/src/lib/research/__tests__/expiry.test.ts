// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '../../security/vault/__tests__/test-globals'
import { DAY, TODAY, daily, entryOf, savedList } from './fixtures'
import type { ResearchEntry } from '@/stores/research-store'
import type { OutOfDate } from '../report'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'

const storage = installBrowserGlobals()

const { useResearchStore } = await import('@/stores/research-store')
const { checkReports } = await import('../expiry')

const good = {
  day: TODAY + 14 * DAY,
  because: 'age' as const,
  price: {
    ref: { cls: 'spot' as const, market: 'okx', id: 'SOL-USDT' },
    pair: 'SOL-USDT',
    frame: '1d' as const,
    above: 72,
    below: 55,
  },
}

/** Checks once, at a moment, with a venue that has these candles. */
async function check(
  now: number,
  candles: Array<CopilotCandle> | Error | null = [],
) {
  const asked: Array<[string, string, string]> = []
  const outs: Array<OutOfDate> = []
  const complete = await checkReports({
    now: () => now,
    history: (market, pair, frame) => {
      asked.push([market, pair, frame])
      if (candles === null) return null
      return candles instanceof Error
        ? Promise.reject(candles)
        : Promise.resolve(candles as never)
    },
    onOut: (_entry, out) => outs.push(out),
  })
  return { asked, outs, complete }
}

function put(entry: ResearchEntry) {
  storage.setItem(...savedList([entry]))
  useResearchStore.setState({ items: [entry], reports: {} })
}
const only = () => useResearchStore.getState().items[0]

beforeEach(() => {
  storage.clear()
  put(entryOf({ good, finishedAt: TODAY + 3_600_000 }))
})

describe('noticing that a report is out of date', () => {
  test('asks nobody before the next candle has closed', async () => {
    const { asked, outs, complete } = await check(TODAY + 5 * 3_600_000)
    expect(asked).toEqual([])
    expect(outs).toEqual([])
    expect(complete).toBe(true)
  })

  test('asks the venue of the report, and tells once', async () => {
    const candles = daily([61, 60, 74], undefined, TODAY + 2 * DAY)
    const later = TODAY + 3 * DAY + 60_000
    const { asked, outs } = await check(later, candles)
    expect(asked[0]).toEqual(['okx', 'SOL-USDT', '1d'])
    expect(outs).toEqual([{ at: TODAY + 3 * DAY, by: 'above', close: 74 }])
    expect(only().out).toEqual(outs[0])
    expect((await check(later + DAY, candles)).outs).toEqual([])
  })

  test('remembers how far it looked', async () => {
    const later = TODAY + 2 * DAY + 60_000
    await check(later, daily([61, 60], undefined, TODAY + DAY))
    expect(only().checkedTo).toBe(later)
    expect(only().out).toBeUndefined()
  })

  test('a venue without an answer is asked again, and proves nothing', async () => {
    const later = TODAY + 2 * DAY
    for (const none of [null, [], new Error('down')] as const) {
      const { outs, complete } = await check(later, none as never)
      expect(outs).toEqual([])
      expect(complete).toBe(false)
      expect(only().checkedTo).toBeUndefined()
    }
  })

  test('candles of another size close at other prices', async () => {
    const hours = daily([61, 80, 61], undefined, TODAY + DAY).map((bar, i) => ({
      ...bar,
      ts: TODAY + DAY + i * 3_600_000,
    }))
    const { outs, complete } = await check(TODAY + 2 * DAY + 60_000, hours)
    expect(outs).toEqual([])
    expect(complete).toBe(false)
  })

  test('its last day ends it, with no price to ask for', async () => {
    const { price: _price, ...byDay } = good
    put(entryOf({ good: byDay }))
    expect((await check(good.day)).outs).toEqual([])
    const { asked, outs } = await check(good.day + 1)
    expect(asked).toEqual([])
    expect(outs).toEqual([{ at: good.day, by: 'day' }])
  })

  test('one that has a newer look is history', async () => {
    put(entryOf({ good, next: 'r-2' }))
    expect((await check(good.day + DAY)).outs).toEqual([])
  })
})
