// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { applyJudged, judge, nextClose, overdue } from '../idea-check'
import { IDEA_LIFE_MS, NO_MEMORY, forget, keep } from '../memory'
import {
  buildMemoryBlock,
  memoryLinked,
  memoryMark,
  sameInstrument,
} from '../memory-block'
import type { AssistantMemory, Idea, IdeaMemory } from '../memory'

const HOUR = 60 * 60_000
const FOUR = 4 * HOUR
/** Half an hour into the candle that opened at 08:00. */
const NOW = Date.UTC(2026, 11, 26, 8, 30)
const OPEN = Date.UTC(2026, 11, 26, 8)

const idea = (extra: Partial<Idea> = {}): Idea => ({
  ref: 'spot:bitget:SOL-USDT',
  symbol: 'SOL',
  side: 'long',
  startsAt: { price: 60, when: 'above' },
  wrongAt: 56,
  timeframe: '4h',
  until: NOW + IDEA_LIFE_MS,
  tell: true,
  ...extra,
})

const withIdea = (extra: Partial<Idea> = {}, memory = NO_MEMORY) =>
  keep(memory, { kind: 'idea', text: 'Long SOL', idea: idea(extra) }, NOW)

const only = ({ items }: AssistantMemory) => items[0] as IdeaMemory

/** Closes of the candle from 08:00 on, one after the other. */
const bars = (...closes: Array<number>) =>
  closes.map((close, i) => ({ ts: OPEN + i * FOUR, close }))

const later = (candles: number) => OPEN + candles * FOUR

describe('what a close does to an idea', () => {
  test('above its price it is on, below the other one it is wrong', () => {
    const start = only(withIdea())
    const on = judge(start, bars(59, 60.5), later(2))
    expect(on.state).toBe('on')
    expect(on.turned).toEqual({ at: later(2), close: 60.5 })
    const wrong = judge(on, bars(59, 60.5, 57, 55.9), later(4))
    expect(wrong.state).toBe('wrong')
    expect(wrong.turned).toEqual({ at: later(4), close: 55.9 })
  })

  test('touching the price is not a close beyond it', () => {
    const item = judge(only(withIdea()), bars(60, 56), later(2))
    expect(item.state).toBe('waiting')
    expect(item.checkedTo).toBe(later(2))
  })

  test('a short is the other way round', () => {
    const start = only(
      withIdea({
        side: 'short',
        startsAt: { price: 50, when: 'below' },
        wrongAt: 54,
      }),
    )
    expect(judge(start, bars(49), later(1)).state).toBe('on')
    expect(judge(start, bars(55), later(1)).state).toBe('wrong')
  })

  test('a candle that is still open says nothing', () => {
    const start = only(withIdea())
    expect(judge(start, bars(70), NOW)).toBe(start)
    expect(judge(start, bars(70), later(1) - 1)).toBe(start)
  })

  test('nor does one that closed before the idea was there', () => {
    const start = only(withIdea())
    const old = [{ ts: OPEN - FOUR, close: 40 }]
    expect(judge(start, old, NOW)).toBe(start)
  })

  test('caught up after days away, the first one that proves it wrong counts', () => {
    const start = only(withIdea())
    const item = judge(start, bars(61, 55, 65, 70).reverse(), later(4))
    expect(item.state).toBe('wrong')
    expect(item.turned?.at).toBe(later(2))
  })

  test('after its month nothing counts', () => {
    const start = only(withIdea({ until: later(1) }))
    const item = judge(start, bars(59, 70), later(2))
    expect(item.state).toBe('waiting')
  })

  test('a price of nothing is a feed that failed', () => {
    const start = only(withIdea())
    expect(judge(start, bars(0, NaN), later(2))).toBe(start)
  })
})

describe('when to look', () => {
  test('at the next close, of the shortest candle in play', () => {
    const memory = withIdea({ timeframe: '1h' }, withIdea())
    expect(nextClose(withIdea(), NOW)).toBe(later(1))
    expect(nextClose(memory, NOW)).toBe(OPEN + HOUR)
    expect(nextClose(NO_MEMORY, NOW)).toBeNull()
    expect(nextClose({ ...memory, on: false }, NOW)).toBeNull()
  })

  test('not before a candle closed, and not twice', () => {
    const memory = withIdea()
    expect(overdue(memory, NOW)).toEqual([])
    expect(overdue(memory, later(1))).toHaveLength(1)
    const judged = judge(only(memory), bars(59), later(1))
    const next = applyJudged(memory, judged, later(1))
    expect(overdue(next, later(1))).toEqual([])
    // Nothing happened, so it is no change to send to another device over a
    // real one.
    expect(only(next).updatedAt).toBe(NOW)
  })

  test('an idea that was changed meanwhile is not touched', () => {
    const memory = withIdea()
    const judged = judge(only(memory), bars(55), later(1))
    const changed = keep(
      memory,
      { kind: 'idea', text: 'Long SOL', idea: idea({ wrongAt: 50 }) },
      NOW + 1,
      only(memory).id,
    )
    expect(applyJudged(changed, judged, later(1))).toEqual(changed)
    const gone = forget(memory, [only(memory).id], NOW + 1)
    expect(applyJudged(gone, judged, later(1)).items).toEqual([])
  })
})

describe('what goes along with a question', () => {
  const rules = keep(NO_MEMORY, { kind: 'rule', text: 'Risk 1%' }, NOW)

  test('rules always, an idea only over its own coin', () => {
    const memory = withIdea({}, rules)
    const sol = buildMemoryBlock(memory, 'perp:okx-futures:SOL-USDT-USDT', NOW)
    expect(sol).toContain('Risk 1%')
    expect(sol).toContain('Long SOL')
    expect(sol).toContain('proven wrong by a 4h close below 56')
    const btc = buildMemoryBlock(memory, 'spot:okx:BTC-USDT', NOW)
    expect(btc).toContain('Risk 1%')
    expect(btc).not.toContain('56')
    expect(btc).toContain('ideas about SOL')
    expect(buildMemoryBlock(memory, null, NOW)).toContain('ideas about SOL')
  })

  test('nothing remembered is nothing said', () => {
    expect(buildMemoryBlock(NO_MEMORY, 'spot:okx:BTC-USDT', NOW)).toBeNull()
  })

  test('a look at a candle that changed nothing does not change it', () => {
    const memory = withIdea()
    const next = applyJudged(
      memory,
      judge(only(memory), bars(59), later(1)),
      later(1),
    )
    const ref = 'spot:bitget:SOL-USDT'
    expect(buildMemoryBlock(next, ref, later(1))).toBe(
      buildMemoryBlock(memory, ref, NOW),
    )
  })

  test('one proven wrong is told for a week, with the close that did it', () => {
    const memory = withIdea()
    const wrong = applyJudged(
      memory,
      judge(only(memory), bars(55), later(1)),
      later(1),
    )
    const ref = 'spot:bitget:SOL-USDT'
    expect(buildMemoryBlock(wrong, ref, later(2))).toContain(
      'WRONG since 2026-12-26T12:00:00.000Z, closed at 55',
    )
    expect(buildMemoryBlock(wrong, ref, later(60))).toBeNull()
  })
})

describe('the same instrument', () => {
  const MINT = 'So11111111111111111111111111111111111111112'
  test.each([
    ['spot:okx:SOL-USDT', 'spot:kraken:SOL-USD', true],
    ['spot:okx:SOL-USDT', 'perp:okx-futures:SOL-USDT-USDT', true],
    ['spot:okx:SOL-USDT', 'spot:okx:BTC-USDT', false],
    ['spot:okx:META-USDT', 'stocks:alpaca:META', false],
    ['stocks:alpaca:META', 'stocks:alpaca:META', true],
    [`dex:jupiter:${MINT}-USDC`, `memecoin:jupiter:${MINT}-SOL`, true],
    [`dex:jupiter:${MINT}-USDC`, `dex:base:${MINT}-USDC`, false],
    ['prediction:kalshi:FED-26-T1', 'prediction:kalshi:FED-26-T2', false],
    ['prediction:kalshi:FED-26-T1', 'prediction:kalshi:FED-26-T1', true],
  ])('%s and %s: %p', (a, b, same) => {
    expect(sameInstrument(a, b)).toBe(same)
  })
})

test('the mark in an answer names its memory, and nothing else is one', () => {
  expect(memoryMark('m1a2z')).toBe('[·](#memory/m1a2z)')
  expect(memoryLinked('#memory/m1a2z')).toBe('m1a2z')
  expect(memoryLinked('#memory/../x')).toBeNull()
  expect(memoryLinked('https://x.test/#memory/m1a2z')).toBeNull()
  expect(memoryLinked(undefined)).toBeNull()
})
