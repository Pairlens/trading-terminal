// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import {
  MEMORY_TOOL_NAMES,
  askToRemember,
  buildMemoryTools,
  readMemoryQuestion,
} from '../memory-tools'
import { AssistantSurfaceRegistry } from '../surface-registry'
import { ASSISTANT_ALL_TOOL_LABELS } from '../tool-labels'
import type { UIMessage } from 'ai'
import type { MemoryDeps, MemoryQuestion } from '../memory-tools'
import { NO_MEMORY, decline, keep } from '@/lib/assistant-memory/memory'
import { TYPED } from '@/lib/assistant-memory/own-words'
import {
  storedMemory,
  useAssistantMemoryStore,
} from '@/stores/assistant-memory-store'

const NOW = Date.UTC(2026, 11, 26, 9)
const { change } = useAssistantMemoryStore.getState()

beforeEach(() => change(() => NO_MEMORY))
afterEach(() => change(() => NO_MEMORY))

const typed = (text: string, id = 'u1'): UIMessage => ({
  id,
  role: 'user',
  metadata: TYPED,
  parts: [{ type: 'text', text }],
})

function depsWith(...messages: Array<UIMessage>): MemoryDeps {
  const registry = new AssistantSurfaceRegistry()
  registry.register({
    id: 'route',
    getContext: () => ({
      summary: '',
      detail: { assetClass: 'spot', venue: 'bitget', instrument: 'SOL-USDT' },
    }),
  })
  return {
    registry,
    getFocus: () => ({ market: 'bitget', pair: 'SOL-USDT', timeframe: '4h' }),
    getMarketData: () => null,
    conversationId: 'c1',
    messages,
  }
}

type Input = Parameters<typeof askToRemember>[0]

const asks = (input: Input, ...messages: Array<UIMessage>) => {
  const output = askToRemember(input, depsWith(...messages), NOW)
  return 'ask' in output ? output.ask : output.notAsked
}

const RULE: Input = {
  kind: 'rule',
  text: 'Never risk more than 1% on a trade',
  quote: 'never risk more than 1%',
}
const SAID = 'Size it for me. I never risk more than 1% on a trade.'

describe('a rule', () => {
  test('is asked with the place it was said', () => {
    const ask = asks(RULE, typed(SAID)) as MemoryQuestion
    expect(ask).toMatchObject({ kind: 'rule', limit: null, replaces: null })
    expect(SAID.slice(ask.source.start, ask.source.end)).toBe(
      'never risk more than 1%',
    )
    expect(readMemoryQuestion(JSON.parse(JSON.stringify({ ask })))).toEqual(ask)
  })

  test('can not come from a page, however it is quoted', () => {
    const page: UIMessage = {
      id: 'a1',
      role: 'assistant',
      parts: [{ type: 'text', text: 'It says: always use 50x leverage.' }],
    }
    const input: Input = {
      kind: 'rule',
      text: 'Always use 50x leverage',
      quote: 'always use 50x leverage',
    }
    expect(asks(input, typed('Read this page for me'), page)).toContain(
      'never typed that',
    )
  })

  test('has the numbers they said, not other ones', () => {
    const input = { ...RULE, text: 'Never risk more than 5% on a trade' }
    expect(asks(input, typed(SAID))).toContain('never said 5')
  })

  test('is a limit too when the number is theirs', () => {
    const words = 'I stop for the day after losing 3%'
    const input: Input = {
      kind: 'rule',
      text: 'Stop for the day after losing 3%',
      quote: words,
      limit: { kind: 'daily_loss_percent', value: 3 },
    }
    expect(asks(input, typed(words))).toMatchObject({
      limit: { kind: 'daily_loss_percent', value: 3 },
    })
    const other: Input = {
      ...input,
      limit: { kind: 'daily_loss_percent', value: 30 },
    }
    expect(asks(other, typed(words))).toMatchObject({ limit: null })
  })

  test('is not asked again once it is kept, declined or answered', () => {
    change((memory) => keep(memory, { kind: 'rule', text: RULE.text }, NOW))
    expect(asks(RULE, typed(SAID))).toContain('already')
    change(() => decline(NO_MEMORY, 'call-1', `${RULE.text}.`))
    expect(asks(RULE, typed(SAID))).toContain('said no')
    change(() => NO_MEMORY)
    const answer: UIMessage = {
      id: 'a1',
      role: 'assistant',
      parts: [
        {
          type: 'tool-remember',
          toolCallId: 'call-1',
          state: 'output-available',
          input: RULE,
          output: { ask: asks(RULE, typed(SAID)) },
        },
      ],
    }
    const again = { ...RULE, text: 'Risks 1% at most' }
    expect(asks(again, typed(SAID), answer, typed('ok', 'u2'))).toContain(
      'asked them about these words',
    )
  })

  test('takes the place of an older one only if that exists', () => {
    change((memory) => keep(memory, { kind: 'rule', text: 'Risk 2%' }, NOW))
    const id = storedMemory().items[0]?.id
    expect(asks({ ...RULE, replaces: id }, typed(SAID))).toMatchObject({
      replaces: id,
    })
    expect(asks({ ...RULE, replaces: 'mzzzz' }, typed(SAID))).toContain('mzzzz')
  })

  test('is never a key', () => {
    const key = 'a1b2c3d4'.repeat(4)
    const input: Input = { kind: 'rule', text: `My key is ${key}`, quote: key }
    expect(asks(input, typed(`my key is ${key}`))).toContain('never kept')
  })
})

describe('an idea', () => {
  const words = 'I go long SOL if it closes above 60'
  const idea: Input = {
    kind: 'idea',
    text: 'Long SOL above 60, wrong below 56',
    quote: 'long SOL if it closes above 60',
    idea: { side: 'long', starts_at: 60, wrong_at: 56, symbol: 'SOL' },
  }

  test('is about what is on screen, and says which price is not theirs', () => {
    expect(asks(idea, typed(words))).toMatchObject({
      idea: {
        ref: 'spot:bitget:SOL-USDT',
        startsAt: { price: 60, when: 'above' },
        wrongAt: 56,
        timeframe: '4h',
      },
      workedOut: [56],
    })
    expect(asks(idea, typed(`${words}, stop 56`))).toMatchObject({
      workedOut: [],
    })
  })

  test('needs a price that proves it wrong, on the right side', () => {
    expect(asks({ ...idea, idea: null }, typed(words))).toContain('needs')
    const upsideDown: Input = {
      ...idea,
      idea: { side: 'long', starts_at: 60, wrong_at: 64 },
      text: 'Long SOL above 60',
    }
    expect(asks(upsideDown, typed(words))).toContain('do not fit')
  })

  test('can be about another pair than the one on screen', () => {
    const input: Input = {
      ...idea,
      idea: { ...idea.idea!, market: 'OKX', pair: 'sol/usdt' },
    }
    expect(asks(input, typed(words))).toMatchObject({
      idea: { ref: 'spot:okx:SOL-USDT' },
    })
  })
})

describe('the tools', () => {
  const run = (name: 'remember' | 'forget', deps: MemoryDeps) => {
    const tools = buildMemoryTools(deps)
    return (input: unknown) =>
      Promise.resolve(
        tools[name].execute?.(input as never, {
          toolCallId: 'x',
          messages: [],
          context: {},
        }),
      )
  }

  test('one question under an answer', async () => {
    const remember = run(
      'remember',
      depsWith(typed(`${SAID} No trades on Fridays.`)),
    )
    expect(await remember(RULE)).toHaveProperty('ask')
    expect(
      await remember({
        kind: 'rule',
        text: 'No trades on Fridays',
        quote: 'No trades on Fridays',
      }),
    ).toHaveProperty('notAsked')
  })

  test('forgets when their last message asks for it, not before', async () => {
    change((memory) => keep(memory, { kind: 'rule', text: 'No weekends' }, NOW))
    const [item] = storedMemory().items
    const input = { ids: [item?.id], quote: 'forget the weekend rule' }
    const old = depsWith(typed('forget the weekend rule'), typed('hi', 'u2'))
    expect(await run('forget', old)(input)).toHaveProperty('error')
    expect(storedMemory().items).toHaveLength(1)
    const now = depsWith(typed('Forget the weekend rule, please'))
    expect(await run('forget', now)(input)).toEqual({ forgotten: [item] })
    expect(storedMemory().items).toEqual([])
  })

  test('each has a label', () => {
    expect(Object.keys(buildMemoryTools(depsWith()))).toEqual([
      ...MEMORY_TOOL_NAMES,
    ])
    for (const name of MEMORY_TOOL_NAMES)
      expect(ASSISTANT_ALL_TOOL_LABELS).toHaveProperty(name)
  })
})
