// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, describe, expect, test } from 'bun:test'
import {
  anthropicInferenceManifest,
  createAnthropicInferencePlugin,
} from '../anthropic-inference'
import {
  createDeepseekInferencePlugin,
  deepseekInferenceManifest,
} from '../deepseek-inference'
import {
  createOpenaiInferencePlugin,
  openaiInferenceManifest,
} from '../openai-inference'
import {
  createOpenrouterInferencePlugin,
  openrouterInferenceManifest,
} from '../openrouter-inference'
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
} from '@ai-sdk/provider'
import type { PluginInstance } from '@pairlens/plugin-system/types'

// The host asks every provider the same way: `reasoning: 'high'`. What leaves
// the device is each vendor's own spelling of it, and getting one wrong is a
// 400 on somebody's first question. So this reads the requests themselves.

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

type Sent = { url: string; body: Record<string, unknown>; headers: Headers }

/** Record every request and refuse it: only the asking is under test. */
function record(
  answer: (nth: number) => Response = () => new Response('{}', { status: 400 }),
): Array<Sent> {
  const sent: Array<Sent> = []
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({
      url: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : {},
      headers: new Headers(init?.headers),
    })
    return Promise.resolve(answer(sent.length))
  }) as typeof fetch
  return sent
}

async function ask(
  plugin: PluginInstance,
  reasoning: LanguageModelV4CallOptions['reasoning'],
  model?: string,
): Promise<void> {
  await plugin.initialize?.({ apiKey: 'user-key' })
  const language = (await plugin.getLanguageModel?.('chat', {
    model,
  })) as LanguageModelV4
  await Promise.resolve(
    language.doGenerate({
      prompt: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
      reasoning,
    }),
  ).catch(() => {})
}

describe('OpenAI', () => {
  const create = () => createOpenaiInferencePlugin(openaiInferenceManifest)

  test('goes through Responses, and asks OpenAI to keep nothing', async () => {
    const sent = record()
    await ask(create(), 'xhigh')
    expect(sent[0].url).toBe('https://api.openai.com/v1/responses')
    expect(sent[0].body['model']).toBe('gpt-6.2-sol')
    expect(sent[0].body['store']).toBe(false)
    expect(sent[0].body['reasoning']).toMatchObject({ effort: 'xhigh' })
  })

  test('an organization without reasoning summaries still gets its answer', async () => {
    const refusal = {
      error: {
        message:
          'Your organization must be verified to generate reasoning summaries.',
      },
    }
    const sent = record(() => Response.json(refusal, { status: 400 }))
    await ask(create(), 'medium')
    expect(sent).toHaveLength(2)
    expect(sent[0].body['reasoning']).toHaveProperty('summary')
    expect(sent[1].body['reasoning']).toEqual({ effort: 'medium' })
    expect(sent[1].body['store']).toBe(false)
  })

  test('any other refusal is not asked again', async () => {
    const sent = record()
    await ask(create(), 'medium')
    expect(sent).toHaveLength(1)
  })
})

describe('Anthropic', () => {
  const create = () =>
    createAnthropicInferencePlugin(anthropicInferenceManifest)

  test('effort, and thinking that survives a changed system prompt', async () => {
    const sent = record()
    await ask(create(), 'low')
    expect(sent[0].body['model']).toBe('claude-opus-5-6')
    expect(sent[0].body['output_config']).toEqual({ effort: 'low' })
    expect(sent[0].body['thinking']).toEqual({
      type: 'adaptive',
      display: 'summarized',
      block_binding: { prefix_mismatch_behavior: 'drop_block' },
    })
    expect(sent[0].headers.get('anthropic-beta')).toContain('thinking-binding')
  })

  test('a model from before that rule is not sent it', async () => {
    const sent = record()
    await ask(create(), undefined, 'claude-haiku-4-5')
    expect(sent[0].body['thinking']).toBeUndefined()
    expect(sent[0].headers.get('anthropic-beta') ?? '').not.toContain(
      'thinking-binding',
    )
  })
})

describe('the OpenAI-compatible vendors', () => {
  test('DeepSeek: a level is a level, "none" is a switch', async () => {
    const sent = record()
    const plugin = createDeepseekInferencePlugin(deepseekInferenceManifest)
    await ask(plugin, 'max')
    await ask(plugin, 'none', 'deepseek-v4-pro')
    expect(sent[0].body['reasoning_effort']).toBe('max')
    expect(sent[1].body['model']).toBe('deepseek-v4-pro')
    expect(sent[1].body['reasoning_effort']).toBeUndefined()
    expect(sent[1].body['thinking']).toEqual({ type: 'disabled' })
  })

  test('OpenRouter: its own field, and nothing when nothing was asked', async () => {
    const sent = record()
    const plugin = createOpenrouterInferencePlugin(openrouterInferenceManifest)
    await ask(plugin, 'high', 'z-ai/glm-5.3')
    await ask(plugin, undefined)
    expect(sent[0].body['reasoning']).toEqual({ effort: 'high' })
    expect(sent[0].body['reasoning_effort']).toBeUndefined()
    expect('reasoning' in sent[1].body).toBe(false)
  })
})

// Claude caches nothing unless the request says where. Without the marks no
// error comes back, only a bill several times the size, so they are pinned.
describe('what Claude is asked to keep', () => {
  const MARK = { type: 'ephemeral' }

  async function askWithSystem(plugin: PluginInstance, model: string) {
    await plugin.initialize?.({ apiKey: 'user-key' })
    const language = (await plugin.getLanguageModel?.('chat', {
      model,
    })) as LanguageModelV4
    await Promise.resolve(
      language.doGenerate({
        prompt: [
          { role: 'system', content: 'who you are' },
          { role: 'user', content: [{ type: 'text', text: 'hi' }] },
        ],
        tools: [
          {
            type: 'function',
            name: 'get_ticker',
            inputSchema: { type: 'object', properties: {} },
          },
        ],
      }),
    ).catch(() => {})
  }

  test('straight to Anthropic, for a new model and an old one', async () => {
    for (const model of ['claude-opus-5-6', 'claude-haiku-4-5']) {
      const sent = record()
      await askWithSystem(
        createAnthropicInferencePlugin(anthropicInferenceManifest),
        model,
      )
      expect(sent[0].body['system']).toEqual([
        { type: 'text', text: 'who you are', cache_control: MARK },
      ])
      expect(sent[0].body['cache_control']).toEqual(MARK)
      // Two marks, not more: the API refuses a fifth.
      const marks = JSON.stringify(sent[0].body).match(/"cache_control"/g)
      expect(marks).toHaveLength(2)
    }
  })

  test('through OpenRouter, and only for Claude', async () => {
    const sent = record()
    const create = () =>
      createOpenrouterInferencePlugin(openrouterInferenceManifest)
    await askWithSystem(create(), 'anthropic/claude-sonnet-5.6')
    await askWithSystem(create(), 'z-ai/glm-5.3')
    expect(sent[0].body['cache_control']).toEqual(MARK)
    expect((sent[0].body['messages'] as Array<unknown>)[0]).toEqual({
      role: 'system',
      content: [{ type: 'text', text: 'who you are', cache_control: MARK }],
    })
    expect(JSON.stringify(sent[1].body)).not.toContain('cache_control')
  })
})

describe('listing models', () => {
  test('a refused key can be told from a bad moment', async () => {
    record(() => new Response('no such key', { status: 401 }))
    const plugin = createAnthropicInferencePlugin(anthropicInferenceManifest)
    await plugin.initialize?.({ apiKey: 'user-key' })
    await expect(plugin.listModels?.()).rejects.toMatchObject({ status: 401 })
  })

  test('the key travels only to the vendor it belongs to', async () => {
    const sent = record(() => Response.json({ data: [] }))
    const plugin = createOpenaiInferencePlugin(openaiInferenceManifest)
    await plugin.initialize?.({ apiKey: 'user-key' })
    expect(await plugin.listModels?.()).toEqual([])
    expect(sent.map(({ url }) => url)).toEqual([
      'https://api.openai.com/v1/models',
    ])
    expect(sent[0].headers.get('authorization')).toBe('Bearer user-key')
  })
})
