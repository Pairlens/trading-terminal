// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import {
  anthropicModels,
  chatGptModels,
  deepseekModels,
  geminiModels,
  groqModels,
  openAiModels,
  openRouterModels,
  xaiModels,
} from '../lib/ai-models'
import type { AiModel } from '@pairlens/shared/ai-models'

// What the picker shows is decided here, from ids alone for most vendors. The
// lists are the ones the vendors answered in December 2026, shortened.

const ids = (...list: Array<string>) => list.map((id) => ({ id }))
const current = (models: Array<AiModel>) =>
  models.filter((model) => !model.older).map((model) => model.id)
const older = (models: Array<AiModel>) =>
  models.filter((model) => model.older).map((model) => model.id)
const byId = (models: Array<AiModel>, id: string) =>
  models.find((model) => model.id === id)

function claude(id: string, name: string, levels: Array<string>) {
  return {
    id,
    display_name: name,
    created_at: '2026-12-01T00:00:00Z',
    capabilities: {
      effort: {
        supported: levels.length > 0,
        ...Object.fromEntries(
          ['low', 'medium', 'high', 'xhigh', 'max'].map((level) => [
            level,
            { supported: levels.includes(level) },
          ]),
        ),
      },
    },
  }
}

describe('Anthropic', () => {
  const all = ['low', 'medium', 'high', 'xhigh', 'max']
  const models = anthropicModels([
    claude('claude-haiku-5-5', 'Claude Haiku 5.5', all),
    claude('claude-sonnet-5-5', 'Claude Sonnet 5.5', all),
    claude('claude-opus-5-6', 'Claude Opus 5.6', all),
    claude('claude-sonnet-5-6', 'Claude Sonnet 5.6', all),
    claude('claude-fable-5-2', 'Claude Fable 5.2', all),
    claude('claude-opus-5-5', 'Claude Opus 5.5', all),
    claude('claude-opus-4-6', 'Claude Opus 4.6', [
      'low',
      'medium',
      'high',
      'max',
    ]),
    claude('claude-haiku-4-5-20251001', 'Claude Haiku 4.5', []),
  ])

  test('the newest of each family is current, most capable first', () => {
    expect(current(models)).toEqual([
      'claude-fable-5-2',
      'claude-opus-5-6',
      'claude-sonnet-5-6',
      'claude-haiku-5-5',
    ])
    expect(older(models)).toEqual([
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'claude-opus-4-6',
      'claude-haiku-4-5-20251001',
    ])
  })

  test('levels come from the API, the starting one from the model line', () => {
    expect(byId(models, 'claude-opus-5-6')).toMatchObject({
      shortName: 'Opus 5.6',
      efforts: all,
      defaultEffort: 'medium',
      hint: 'hard-work',
    })
    expect(byId(models, 'claude-fable-5-2')?.defaultEffort).toBe('high')
    expect(byId(models, 'claude-sonnet-5-5')?.defaultEffort).toBe('high')
    expect(byId(models, 'claude-opus-4-6')?.efforts).not.toContain('xhigh')
    expect(byId(models, 'claude-haiku-4-5-20251001')?.efforts).toBeUndefined()
  })

  test('only a current model says what it is for', () => {
    expect(byId(models, 'claude-opus-5-5')?.hint).toBeUndefined()
  })
})

describe('OpenAI', () => {
  const models = openAiModels(
    ids(
      'gpt-6.3-astra',
      'gpt-6.2-astra',
      'gpt-6.2-astra-pro',
      'gpt-6.2-sol',
      'gpt-6.1-terra',
      'gpt-6-luna',
      'gpt-6-sol',
      'gpt-6-sol-2026-09-03',
      'gpt-5.4',
      'gpt-5-mini',
      'gpt-4o-mini',
      'gpt-4-0613',
      'o3',
      'gpt-6.2-cyber',
      'gpt-5.3-codex',
      'gpt-audio-mini',
      'gpt-4o-mini-tts',
      'whisper-1',
      'text-embedding-3-large',
      'chatgpt-image-latest',
    ),
  )

  test('keeps what you can hold a chat with, one row per model', () => {
    expect(current(models)).toEqual([
      'gpt-6.3-astra',
      'gpt-6.2-sol',
      'gpt-6.1-terra',
      'gpt-6-luna',
    ])
    expect(older(models)).toEqual([
      'gpt-6.2-astra',
      'gpt-6.2-astra-pro',
      'gpt-6-sol',
      'gpt-5.4',
      'gpt-5-mini',
      'gpt-4o-mini',
      'o3',
    ])
  })

  test('names read the way OpenAI writes them', () => {
    expect(byId(models, 'gpt-6.3-astra')?.name).toBe('GPT-6.3 Astra')
    expect(byId(models, 'gpt-4o-mini')?.name).toBe('GPT-4o Mini')
    expect(byId(models, 'o3')?.name).toBe('o3')
  })

  test('"none" only where the model takes it', () => {
    expect(byId(models, 'gpt-6-luna')?.efforts?.[0]).toBe('none')
    expect(byId(models, 'gpt-6.1-terra')?.efforts?.[0]).toBe('none')
    expect(byId(models, 'gpt-6.2-sol')?.efforts?.[0]).toBe('low')
    expect(byId(models, 'gpt-4o-mini')?.efforts).toBeUndefined()
  })

  test('a line nobody has heard of gets only the levels every model has', () => {
    const [nova] = openAiModels(ids('gpt-7-nova'))
    expect(nova.name).toBe('GPT-7 Nova')
    expect(nova.efforts).toEqual(['low', 'medium', 'high'])
  })

  test("a plan keeps OpenAI's own order and names, and never talks of cost", () => {
    const plan = chatGptModels([
      { slug: 'gpt-6-luna', name: 'Luna' },
      { slug: 'gpt-6.3-astra', name: 'Astra' },
      { slug: 'something-new', name: 'Something new' },
    ])
    expect(plan.map((model) => model.name)).toEqual([
      'Luna',
      'Astra',
      'Something new',
    ])
    expect(plan[0].hint).toBe('fastest')
    expect(plan[1].efforts).toContain('max')
    expect(plan[2].efforts).toBeUndefined()
  })
})

describe('Gemini', () => {
  const models = geminiModels(
    ids(
      'models/gemini-4-argon',
      'models/gemini-4-carbon',
      'models/gemini-3.8-flash',
      'models/gemini-3.6-flash',
      'models/gemini-3.5-flash-lite',
      'models/gemini-3.1-pro-preview',
      'models/gemini-3.1-flash-image',
      'models/gemini-embedding-001',
      'models/gemini-flash-latest',
      'models/gemini-2.5-flash-preview-09-2025',
      'models/gemini-3.5-flash-live',
      'models/gemma-4-31b-it',
    ),
  )

  test('drops the prefix, the other jobs and the aliases', () => {
    expect(current(models)).toEqual([
      'gemini-4-argon',
      'gemini-4-carbon',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
    ])
    expect(older(models)).toEqual([
      'gemini-3.6-flash',
      'gemini-3.1-pro-preview',
    ])
    expect(byId(models, 'gemini-3.5-flash-lite')).toMatchObject({
      name: 'Gemini 3.5 Flash-Lite',
      shortName: '3.5 Flash-Lite',
      defaultEffort: 'minimal',
    })
    expect(byId(models, 'gemini-3.8-flash')?.efforts).toEqual([
      'low',
      'medium',
      'high',
    ])
  })
})

describe('the rest', () => {
  test('xAI: 4.20 is an older model than 4.3', () => {
    const models = xaiModels(
      ids('grok-4.20', 'grok-4.3', 'grok-4.7', 'grok-4.6', 'grok-imagine-2'),
    )
    expect(current(models)).toEqual(['grok-4.7', 'grok-4.6'])
    expect(older(models)).toEqual(['grok-4.3', 'grok-4.20'])
    expect(byId(models, 'grok-4.7')).toMatchObject({
      name: 'Grok 4.7',
      defaultEffort: 'high',
    })
    expect(byId(models, 'grok-4.20')?.efforts).toBeUndefined()
  })

  test('Groq: speech and guard models are not listed', () => {
    const models = groqModels(
      ids(
        'whisper-large-v3',
        'openai/gpt-oss-20b',
        'openai/gpt-oss-safeguard-20b',
        'llama-3.3-70b-versatile',
        'newlab/tern-9b',
      ),
    )
    expect(models.map((model) => model.name)).toEqual([
      'Llama 3.3 70B',
      'GPT-OSS 20B',
      'tern-9b',
    ])
  })

  test('DeepSeek: the flash model is listed once', () => {
    const both = deepseekModels(
      ids('deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-pro'),
    )
    expect(both.map((model) => model.id)).toEqual([
      'deepseek-flash',
      'deepseek-v4-pro',
    ])
    expect(both[0].efforts).toEqual(['none', 'low', 'high', 'max'])
  })

  test('OpenRouter: price per million, its own levels, no variants', () => {
    const row = (id: string, extra: Record<string, unknown> = {}) => ({
      id,
      name: 'Maker: Some Model',
      created: 5,
      pricing: { prompt: '0.000004', completion: '0.00002' },
      supported_parameters: ['tools'],
      ...extra,
    })
    const models = openRouterModels([
      row('maker/some-model', {
        reasoning: {
          supported_efforts: ['max', 'high', 'low'],
          default_effort: 'max',
        },
      }),
      row('maker/some-model:batch'),
      row('~maker/latest'),
      row('maker/draws-only', { supported_parameters: ['seed'] }),
      row('maker/some-model:free', {
        name: 'Maker: Some Model (free)',
        pricing: { prompt: '0', completion: '0' },
      }),
      row('openrouter/auto', { pricing: { prompt: '-1', completion: '-1' } }),
    ])
    expect(models.map((model) => model.id)).toEqual([
      'maker/some-model',
      'maker/some-model:free',
      'openrouter/auto',
    ])
    expect(models[0]).toEqual({
      id: 'maker/some-model',
      name: 'Some Model',
      createdAt: 5,
      price: { input: 4, output: 20 },
      efforts: ['low', 'high', 'max'],
      defaultEffort: 'max',
    })
    expect(models[1].price).toEqual({ input: 0, output: 0 })
    expect(models[2].price).toBeUndefined()
  })
})
