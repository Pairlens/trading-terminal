// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { checkIdeas } from '../idea-watch'
import { IDEA_LIFE_MS, NO_MEMORY, keep } from '../memory'
import type { Idea, IdeaMemory } from '../memory'
import type { ProbeHistoryOptions } from '@/lib/market-data-provider'
import { useAssistantMemoryStore } from '@/stores/assistant-memory-store'

const FOUR = 4 * 60 * 60_000
const START = Date.UTC(2026, 11, 26, 8, 30)
const OPEN = Date.UTC(2026, 11, 26, 8)

const SOL: Idea = {
  ref: 'spot:bitget:SOL-USDT',
  symbol: 'SOL',
  side: 'long',
  startsAt: { price: 60, when: 'above' },
  wrongAt: 56,
  timeframe: '4h',
  until: START + IDEA_LIFE_MS,
  tell: true,
}

const remember = (...ideas: Array<Idea>) =>
  useAssistantMemoryStore
    .getState()
    .change(() =>
      ideas.reduce(
        (memory, idea) =>
          keep(
            memory,
            { kind: 'idea', text: `Long ${idea.symbol}`, idea },
            START,
          ),
        NO_MEMORY,
      ),
    )

const states = () =>
  useAssistantMemoryStore
    .getState()
    .memory.items.map((item) => item.kind === 'idea' && item.state)

/** A venue with these closes from 08:00 on, that gives `page` at a time. */
function venue(closes: Array<number>, page = 300, step = FOUR) {
  const asked: Array<string> = []
  const turned: Array<IdeaMemory> = []
  const candles = closes.map((close, i) => ({
    ts: OPEN + i * step,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  }))
  return {
    asked,
    turned,
    options: {
      history: (
        market: string,
        pair: string,
        timeframe: string,
        limit: number,
        options?: ProbeHistoryOptions,
      ) => {
        asked.push(`${market} ${pair} ${timeframe}`)
        const before = options?.endTs ?? Infinity
        return Promise.resolve(
          candles.filter(({ ts }) => ts < before).slice(-Math.min(limit, page)),
        )
      },
      onTurned: (item: IdeaMemory) => turned.push(item),
      now: () => OPEN + closes.length * FOUR,
    },
  }
}

const clear = () => useAssistantMemoryStore.getState().change(() => NO_MEMORY)
beforeEach(clear)
afterEach(clear)

describe('looking at the ideas', () => {
  test('says once that one turned on', async () => {
    remember(SOL)
    const { options, turned, asked } = venue([59, 61])
    expect(await checkIdeas(options)).toBe(true)
    expect(await checkIdeas(options)).toBe(true)
    expect(turned.map(({ state, turned: at }) => [state, at?.close])).toEqual([
      ['on', 61],
    ])
    expect(states()).toEqual(['on'])
    expect(asked).toHaveLength(1)
  })

  test('asks once for two ideas on the same candles', async () => {
    remember(SOL, { ...SOL, wrongAt: 58.5, startsAt: null })
    const { options, turned, asked } = venue([58])
    await checkIdeas(options)
    expect(asked).toEqual(['bitget SOL-USDT 4h'])
    expect(states()).toEqual(['waiting', 'wrong'])
    expect(turned).toHaveLength(1)
  })

  test('goes back page by page to where it left off', async () => {
    remember(SOL)
    const closes = [59, 55, ...Array<number>(18).fill(65)]
    const { options, turned, asked } = venue(closes, 5)
    expect(await checkIdeas(options)).toBe(true)
    expect(asked.length).toBeGreaterThan(3)
    expect(turned[0]?.state).toBe('wrong')
    expect(turned[0]?.turned?.close).toBe(55)
  })

  test('a venue that does not answer leaves it for the next look', async () => {
    remember(SOL)
    const { options } = venue([50])
    const failing = () => Promise.reject(new Error('down'))
    expect(await checkIdeas({ ...options, history: failing })).toBe(false)
    expect(await checkIdeas({ ...options, history: () => null })).toBe(false)
    expect(states()).toEqual(['waiting'])
    expect(await checkIdeas(options)).toBe(true)
    expect(states()).toEqual(['wrong'])
  })

  test('smaller candles than it waits for prove nothing', async () => {
    remember(SOL)
    const { options } = venue([50, 50], 300, FOUR / 4)
    expect(await checkIdeas(options)).toBe(false)
    expect(states()).toEqual(['waiting'])
  })

  test('one that was forgotten meanwhile is no news', async () => {
    remember(SOL)
    const { options, turned } = venue([50])
    const history: typeof options.history = (...args) => {
      clear()
      return options.history(...args)
    }
    await checkIdeas({ ...options, history })
    expect(turned).toEqual([])
    expect(states()).toEqual([])
  })
})
