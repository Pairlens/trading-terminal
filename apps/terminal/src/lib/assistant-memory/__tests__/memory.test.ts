// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import {
  IDEA_LIFE_MS,
  MEMORY_COUNT_LIMIT,
  MEMORY_TEXT_LIMIT,
  NO_MEMORY,
  answerLimit,
  decline,
  forget,
  ideaTimeframe,
  ideaTimeframes,
  isUsedIn,
  keep,
  mergeMemory,
  newsIn,
  readMemory,
  renew,
  restore,
  reviseIdea,
  reword,
  seen,
  setWithout,
  unkeep,
} from '../memory'
import type { AssistantMemory, Idea, IdeaMemory } from '../memory'

const NOW = Date.UTC(2026, 11, 26, 9)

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

const rule = (memory: AssistantMemory, text: string, at = NOW) =>
  keep(memory, { kind: 'rule', text }, at)

const texts = ({ items }: AssistantMemory) => items.map(({ text }) => text)

describe('keeping, changing and forgetting', () => {
  test('one line, and not a long one', () => {
    const memory = rule(NO_MEMORY, `  Never\n on Fridays ${'x'.repeat(200)}`)
    expect(memory.items[0]?.text.startsWith('Never on Fridays x')).toBe(true)
    expect(memory.items[0]?.text).toHaveLength(MEMORY_TEXT_LIMIT)
    expect(rule(NO_MEMORY, ' \n ')).toBe(NO_MEMORY)
  })

  test('a changed one keeps its place and its id', () => {
    const memory = rule(rule(NO_MEMORY, 'Risk 1%'), 'No weekends')
    const id = memory.items[0]?.id
    const next = keep(memory, { kind: 'rule', text: 'Risk 2%' }, NOW + 1, id)
    expect(texts(next)).toEqual(['Risk 2%', 'No weekends'])
    expect(next.items[0]?.id).toBe(id)
  })

  test('a full list takes no more, but can still change', () => {
    let memory = NO_MEMORY
    for (let i = 0; i < MEMORY_COUNT_LIMIT; i += 1)
      memory = rule(memory, `Rule ${i}`)
    expect(rule(memory, 'One more')).toBe(memory)
    const id = memory.items[3]?.id
    const next = keep(memory, { kind: 'rule', text: 'New' }, NOW, id)
    expect(next.items[3]?.text).toBe('New')
  })

  test('undo puts a forgotten one back', () => {
    const memory = rule(NO_MEMORY, 'No weekends')
    const [item] = memory.items
    if (!item) throw new Error('nothing kept')
    const without = forget(memory, [item.id], NOW + 1)
    expect(without.items).toEqual([])
    const back = restore(without, item, NOW + 2)
    expect(texts(back)).toEqual(['No weekends'])
    expect(back.gone).toEqual([])
    expect(forget(memory, ['nope'], NOW)).toBe(memory)
  })

  test('and in its own place, when the list is known', () => {
    const memory = ['One', 'Two', 'Three', 'Four'].reduce(
      (all, text) => rule(all, text),
      NO_MEMORY,
    )
    const order = memory.items.map(({ id }) => id)
    const leaving = memory.items.slice(1, 3)
    const without = forget(memory, order.slice(1, 3), NOW + 1)
    // Something new came in meanwhile: it has no place in the old order.
    const back = restore(rule(without, 'Five'), leaving, NOW + 2, order)
    expect(texts(back)).toEqual(['One', 'Two', 'Three', 'Four', 'Five'])
  })

  test('taking back a yes asks again, forgetting it later does not', () => {
    const asked = keep(
      NO_MEMORY,
      { kind: 'rule', text: 'Risk 1%', ask: 'call-1' },
      NOW,
    )
    const id = asked.items[0]?.id ?? ''
    const undone = unkeep(asked, id, undefined, NOW + 1)
    expect(undone.items).toEqual([])
    expect(undone.declined).toEqual([])
    // Forgotten later on, the card it came from has had its answer.
    expect(forget(asked, [id], NOW + 1).declined).toEqual([
      { ask: 'call-1', words: '' },
    ])
  })

  test('taking back a change brings back the old words', () => {
    const memory = rule(NO_MEMORY, 'Risk 1%')
    const [old] = memory.items
    const changed = keep(
      memory,
      { kind: 'rule', text: 'Risk 2%', ask: 'call-2' },
      NOW + 1,
      old?.id,
    )
    expect(texts(changed)).toEqual(['Risk 2%'])
    const undone = unkeep(changed, old?.id ?? '', old, NOW + 2)
    expect(texts(undone)).toEqual(['Risk 1%'])
    expect(undone.gone).toEqual([])
  })

  test('other words are the same memory, no words are no change', () => {
    const memory = rule(NO_MEMORY, 'Risk 1%')
    const id = memory.items[0]?.id ?? ''
    const next = reword(memory, id, '  Risk  0.5% ', NOW + 1)
    expect(next.items[0]).toMatchObject({ id, text: 'Risk 0.5%' })
    expect(reword(memory, id, '  ', NOW + 1)).toBe(memory)
  })

  test('what they said to the limit is kept with the rule', () => {
    const memory = rule(NO_MEMORY, 'At 3% down I stop')
    const id = memory.items[0]?.id ?? ''
    expect(memory.items[0]).toMatchObject({ limit: null })
    const limit = { kind: 'daily_loss_percent', value: 3 } as const
    for (const answer of [limit, 'reminds'] as const) {
      const next = answerLimit(memory, id, answer, NOW + 1)
      expect(readMemory(JSON.parse(JSON.stringify(next)))).toEqual(next)
      expect(next.items[0]).toMatchObject({ limit: answer })
    }
  })

  test('a conversation can go without it', () => {
    const memory = setWithout(NO_MEMORY, 'c1', true)
    expect(isUsedIn(memory, 'c1')).toBe(false)
    expect(isUsedIn(memory, 'c2')).toBe(true)
    expect(isUsedIn(setWithout(memory, 'c1', false), 'c1')).toBe(true)
    expect(isUsedIn({ ...NO_MEMORY, on: false }, 'c2')).toBe(false)
  })
})

describe('an idea', () => {
  const kept = (extra: Partial<Idea>) =>
    keep(NO_MEMORY, { kind: 'idea', text: 'x', idea: idea(extra) }, NOW)
      .items[0] as IdeaMemory | undefined

  test('waits for its price, or is on when they hold it already', () => {
    expect(kept({})?.state).toBe('waiting')
    expect(kept({ startsAt: null })?.state).toBe('on')
  })

  test('is not kept when it would be wrong from the start', () => {
    expect(kept({ wrongAt: 61 })).toBeUndefined()
    expect(kept({ side: 'short' })).toBeUndefined()
    expect(kept({ side: 'short', wrongAt: 64 })).toBeDefined()
    expect(kept({ ref: 'SOL' })).toBeUndefined()
    expect(kept({ wrongAt: 0 })).toBeUndefined()
  })

  test('lasts another month when asked', () => {
    const memory = keep(
      NO_MEMORY,
      { kind: 'idea', text: 'x', idea: idea() },
      NOW,
    )
    const later = NOW + 1_000_000
    const next = renew(memory, memory.items[0]?.id ?? '', later)
    expect((next.items[0] as IdeaMemory).idea.until).toBe(later + IDEA_LIFE_MS)
  })

  test('starts waiting again when its prices move', () => {
    const memory = keep(NO_MEMORY, { kind: 'idea', text: 'x', idea: idea() }, 1)
    const [first] = memory.items as Array<IdeaMemory>
    const wrong: AssistantMemory = {
      ...memory,
      items: [
        {
          ...first,
          state: 'wrong',
          turned: { at: NOW, close: 55 },
          news: true,
        },
      ],
    }
    const moved = reviseIdea(wrong, first.id, idea({ wrongAt: 52 }), 'y', NOW)
    expect(moved.items[0]).toMatchObject({
      id: first.id,
      text: 'y',
      state: 'waiting',
      turned: null,
      checkedTo: NOW,
      news: false,
    })
    // Wrong from the start is not an idea.
    const upside = idea({ wrongAt: 70 })
    expect(reviseIdea(wrong, first.id, upside, 'y', NOW)).toBe(wrong)
  })

  test('is news until they have seen it, the last one first', () => {
    let memory = NO_MEMORY
    for (const text of ['a', 'b', 'c'])
      memory = keep(memory, { kind: 'idea', text, idea: idea() }, NOW)
    const turned = [5, 9, 0]
    memory = {
      ...memory,
      items: (memory.items as Array<IdeaMemory>).map((item, i) => ({
        ...item,
        news: turned[i] > 0,
        turned: { at: NOW + turned[i], close: 61 },
      })),
    }
    const [a, b, c] = memory.items
    expect(newsIn(memory)?.id).toBe(b.id)
    expect(newsIn({ ...memory, on: false })).toBeNull()
    memory = seen(memory, [b.id], NOW)
    expect(newsIn(memory)?.id).toBe(a.id)
    memory = seen(memory, [a.id], NOW)
    expect(newsIn(memory)).toBeNull()
    expect(seen(memory, [a.id, b.id, c.id], NOW)).toBe(memory)
  })

  test('offers no candle so short that a wick decides', () => {
    expect(ideaTimeframes(['1d', '1m', '4h', '15m', '1w', '2x'])).toEqual([
      '15m',
      '4h',
      '1d',
    ])
    expect(ideaTimeframes()).not.toContain('5m')
  })

  test('waits for candles its venue has', () => {
    expect(ideaTimeframe('1h')).toBe('1h')
    expect(ideaTimeframe('1m')).toBe('15m')
    expect(ideaTimeframe('1w')).toBe('1d')
    expect(ideaTimeframe(null)).toBe('4h')
    expect(ideaTimeframe('4h', ['1m', '1h', '1d'])).toBe('1d')
    expect(ideaTimeframe('15m', ['1m', '1h', '1d'])).toBe('1h')
  })
})

describe('what was stored', () => {
  test('comes back the same', () => {
    const memory = decline(
      keep(
        rule(NO_MEMORY, 'No weekends'),
        { kind: 'idea', text: 'Long SOL', idea: idea(), ask: 'call-1' },
        NOW,
      ),
      'call-2',
      'Never on Fridays.',
    )
    expect(readMemory(JSON.parse(JSON.stringify(memory)))).toEqual(memory)
  })

  test('nonsense is left out and the rest stays', () => {
    const good = rule(NO_MEMORY, 'No weekends').items[0]
    const read = readMemory({
      on: 'yes',
      items: [
        good,
        good,
        null,
        7,
        { ...good, id: 'm2', kind: 'secret' },
        { ...good, id: 'm3', kind: 'idea' },
        { ...good, id: 'm4', text: 5 },
      ],
      declined: 'x',
      without: [1, 'c1'],
    })
    expect(texts(read)).toEqual(['No weekends'])
    expect(read.on).toBe(true)
    expect(read.without).toEqual(['c1'])
    expect(readMemory(null)).toEqual(NO_MEMORY)
  })
})

describe('two devices', () => {
  const start = rule(NO_MEMORY, 'No weekends')
  const first = start.items[0]?.id ?? ''

  test('what each kept is on both', () => {
    const laptop = rule(start, 'Risk 1%', NOW + 1)
    const phone = rule(start, 'Short answers', NOW + 2)
    expect(texts(mergeMemory(laptop, phone))).toEqual([
      'No weekends',
      'Short answers',
      'Risk 1%',
    ])
  })

  test('the later change to one line wins, on whichever side', () => {
    const early = keep(start, { kind: 'rule', text: 'A' }, NOW + 1, first)
    const late = keep(start, { kind: 'rule', text: 'B' }, NOW + 2, first)
    expect(texts(mergeMemory(early, late))).toEqual(['B'])
    expect(texts(mergeMemory(late, early))).toEqual(['B'])
  })

  test('forgotten on one is not brought back by the other', () => {
    const gone = forget(start, [first], NOW + 1)
    expect(texts(mergeMemory(start, gone))).toEqual([])
    expect(texts(mergeMemory(gone, start))).toEqual([])
    const back = restore(gone, start.items[0], NOW + 2)
    expect(texts(mergeMemory(gone, back))).toEqual(['No weekends'])
  })

  test('nothing to add leaves the newer copy as it was', () => {
    const newer = rule(rule(start, 'Risk 1%', NOW + 1), 'C', NOW + 2)
    expect(mergeMemory(start, newer)).toEqual(newer)
  })
})
