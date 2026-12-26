// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '../../security/vault/__tests__/test-globals'
import type { AiModel } from '@pairlens/shared/ai-models'
import type { PluginInstance } from '@pairlens/plugin-system'
import type { AiProviderSource } from '../preferred-provider'

const storage = installBrowserGlobals()

const {
  aiChoiceOf,
  answerWith,
  pickAiChoice,
  resolveAiChoice,
  settleAiChoice,
} = await import('../ai-choice')
const {
  __resetPreferredAiProviderForTests,
  getPreferredAiProvider,
  setPreferredAiProvider,
} = await import('../preferred-provider')
const { __resetAiChoicesForTests, readAiChoices, useAiChoiceStore } =
  await import('@/stores/ai-choice-store')

// Three memories in one answer: a conversation keeps its AI, a provider its
// model, a model its effort. Each test is a way they could step on each other.

const OPUS: AiModel = {
  id: 'opus',
  name: 'Claude Opus',
  efforts: ['low', 'medium', 'high'],
  defaultEffort: 'medium',
}
const HAIKU: AiModel = { id: 'haiku', name: 'Claude Haiku' }
const SOL: AiModel = {
  id: 'sol',
  name: 'GPT Sol',
  efforts: ['none', 'low', 'medium', 'high', 'xhigh'],
  defaultEffort: 'medium',
}

function provider(id: string, model?: string): PluginInstance {
  return {
    manifest: {
      id,
      name: id,
      capabilities: [{ id: 'ai:inference', priority: 1 }],
      config: model ? { model: { type: 'string', default: model } } : {},
    },
  } as unknown as PluginInstance
}

const claude = provider('anthropic', 'opus')
const openai = provider('openai', 'sol')
const chatgpt = provider('chatgpt')

function connected(...plugins: Array<PluginInstance>): AiProviderSource {
  return {
    getActivePlugins: () => plugins,
    getPluginForCapability: () => plugins[0] ?? null,
  }
}

const both = connected(claude, openai)
const answer = (source: AiProviderSource, conversation?: string) => {
  const choice = resolveAiChoice(source, conversation)
  return choice
    ? [choice.provider.manifest.id, choice.model.id, choice.effort]
    : null
}

beforeEach(() => {
  __resetPreferredAiProviderForTests()
  setPreferredAiProvider(null)
  __resetAiChoicesForTests()
  const { learn } = useAiChoiceStore.getState()
  learn('anthropic', [OPUS, HAIKU], 'opus')
  learn('openai', [SOL], 'sol')
})
afterEach(() => {
  setPreferredAiProvider(null)
  __resetAiChoicesForTests()
})

describe('a model nobody has described yet', () => {
  test('is marked, and picking it does not pass its id off as its name', () => {
    const groq = provider('groq', 'llama')
    const source = connected(groq)
    pickAiChoice(aiChoiceOf(groq), 'here')
    expect(resolveAiChoice(source, 'here')).toMatchObject({
      model: { id: 'llama', name: 'llama' },
      effort: null,
      unlisted: true,
    })

    const llama = { id: 'llama', name: 'Llama', efforts: ['low' as const] }
    useAiChoiceStore.getState().learn('groq', [llama], 'llama')
    const known = resolveAiChoice(source, 'here')
    expect(known).toMatchObject({ model: llama, effort: 'low' })
    expect(known?.unlisted).toBeUndefined()
  })
})

describe('resolveAiChoice', () => {
  test('nobody connected is no answer, not an error', () => {
    expect(resolveAiChoice(connected())).toBeNull()
  })

  test('starts on the provider’s own model and its default effort', () => {
    expect(answer(both)).toEqual(['anthropic', 'opus', 'medium'])
  })

  test('sends no effort for a model nothing is known about', () => {
    __resetAiChoicesForTests()
    expect(answer(both)).toEqual(['anthropic', 'opus', null])
  })

  test('a provider with no model set uses the first one it lists', () => {
    const only = connected(chatgpt)
    expect(answer(only)).toEqual(['chatgpt', '', null])
    useAiChoiceStore.getState().learn('chatgpt', [SOL], '')
    expect(answer(only)).toEqual(['chatgpt', 'sol', 'medium'])
  })
})

describe('picking', () => {
  test('counts for this conversation and for new ones, not for others', () => {
    settleAiChoice('old', resolveAiChoice(both)!)
    pickAiChoice({ provider: openai, model: SOL, effort: 'high' }, 'here')

    expect(answer(both, 'here')).toEqual(['openai', 'sol', 'high'])
    expect(answer(both, 'new')).toEqual(['openai', 'sol', 'high'])
    expect(answer(both, 'old')).toEqual(['anthropic', 'opus', 'medium'])
  })

  test('each provider comes back with its model, each model with its effort', () => {
    pickAiChoice({ provider: claude, model: OPUS, effort: 'high' }, 'a')
    pickAiChoice({ provider: claude, model: HAIKU, effort: null }, 'a')
    pickAiChoice(aiChoiceOf(openai), 'a')
    expect(answer(both, 'a')).toEqual(['openai', 'sol', 'medium'])

    pickAiChoice(aiChoiceOf(claude), 'a')
    expect(answer(both, 'a')).toEqual(['anthropic', 'haiku', null])
    pickAiChoice({ provider: claude, model: OPUS, effort: 'high' }, 'a')
    expect(answer(both, 'a')).toEqual(['anthropic', 'opus', 'high'])
  })

  test('a conversation whose AI was disconnected goes on with who is there', () => {
    pickAiChoice({ provider: openai, model: SOL, effort: 'low' }, 'here')
    expect(answer(connected(claude), 'here')).toEqual([
      'anthropic',
      'opus',
      'medium',
    ])
    // And gets it back when it is connected again.
    expect(answer(both, 'here')).toEqual(['openai', 'sol', 'low'])
  })

  test('a model changed in the provider’s settings afterwards wins', () => {
    pickAiChoice({ provider: claude, model: HAIKU, effort: null }, null)
    expect(answer(both)).toEqual(['anthropic', 'haiku', null])
    const edited = provider('anthropic', 'opus-next')
    expect(answer(connected(edited))).toEqual(['anthropic', 'opus-next', null])
  })

  test('an effort the model no longer has becomes the nearest one', () => {
    pickAiChoice({ provider: openai, model: SOL, effort: 'xhigh' }, 'a')
    useAiChoiceStore
      .getState()
      .learn('openai', [{ ...SOL, efforts: ['low', 'high'] }], 'sol')
    expect(answer(both, 'a')).toEqual(['openai', 'sol', 'high'])
  })

  test('survives a reload, and drops what makes no sense', () => {
    pickAiChoice({ provider: openai, model: SOL, effort: 'high' }, 'a')
    const saved = readAiChoices()
    expect(saved.models.openai).toEqual({ id: 'sol', over: 'sol' })
    expect(saved.conversations.a).toEqual({
      provider: 'openai',
      model: 'sol',
      effort: 'high',
    })
    expect(saved.known['openai/sol']).toEqual(SOL)

    storage.setItem(
      'pairlens:ai.choices',
      JSON.stringify({
        models: { openai: 'sol' },
        efforts: { 'openai/sol': 'enormous', 'openai/x': 'low' },
        conversations: { a: null, b: { provider: 'openai', model: 'sol' } },
        known: { 'openai/sol': { id: 'sol' } },
      }),
    )
    expect(readAiChoices()).toMatchObject({
      models: {},
      efforts: { 'openai/x': 'low' },
      conversations: { b: { provider: 'openai', model: 'sol' } },
      known: {},
      lately: {},
    })
    storage.setItem('pairlens:ai.choices', '{')
    expect(readAiChoices().models).toEqual({})
  })
})

describe('answerWith', () => {
  test('an AI that was just connected takes over the open conversation', () => {
    settleAiChoice('here', resolveAiChoice(both)!)
    answerWith('openai', both, 'here')
    expect(answer(both, 'here')).toEqual(['openai', 'sol', 'medium'])
    expect(getPreferredAiProvider()).toBe('openai')
  })

  test('without having said which models it has', () => {
    const all = connected(claude, chatgpt)
    settleAiChoice('here', resolveAiChoice(all)!)
    answerWith('chatgpt', all, 'here')
    expect(answer(all, 'here')).toEqual(['chatgpt', '', null])
    useAiChoiceStore.getState().learn('chatgpt', [SOL], '')
    expect(answer(all, 'here')).toEqual(['chatgpt', 'sol', 'medium'])
  })
})
