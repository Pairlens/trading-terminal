// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, describe, expect, test } from 'bun:test'

import { isHttpUrl, normalizeBaseUrl } from '../lib/openai-compatible-provider'
import {
  createGeminiInferencePlugin,
  geminiInferenceManifest,
} from '../gemini-inference'
import {
  LOCAL_INFERENCE_DEFAULT_URL,
  createLocalInferencePlugin,
  localInferenceManifest,
} from '../local-inference'
import {
  createXaiInferencePlugin,
  xaiInferenceManifest,
} from '../xai-inference'
import type { PluginExecuteParams } from '@pairlens/plugin-system/types'

// The three providers that ride the shared OpenAI-compatible factory: xAI,
// Google Gemini's compatibility endpoint, and a model on the user's own
// machine. What matters from the host's side is where a request goes, what it
// carries, and which configs are refused before any request is made.

type Call = { url: string; init: RequestInit }

const realFetch = globalThis.fetch

/** Replace fetch with a recorder that answers one canned completion. */
function stubFetch(
  respond: () => Response = () =>
    Response.json({
      choices: [{ message: { content: 'ok' } }],
      model: 'served-model',
      usage: { prompt_tokens: 3, completion_tokens: 1 },
    }),
): Array<Call> {
  const calls: Array<Call> = []
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} })
    return Promise.resolve(respond())
  }) as typeof fetch
  return calls
}

afterEach(() => {
  globalThis.fetch = realFetch
})

const CONTEXT: PluginExecuteParams['context'] = {
  pair: 'BTC-USDT',
  market: 'okx',
  timeframe: '15m',
  mode: 'paper',
  country: 'ES',
}

const ASK: PluginExecuteParams = {
  capability: 'ai:inference',
  params: { messages: [{ role: 'user', content: 'hi' }] },
  context: CONTEXT,
}

function header(call: Call, name: string): string | undefined {
  return (call.init.headers as Record<string, string> | undefined)?.[name]
}

function body(call: Call): Record<string, unknown> {
  return JSON.parse(String(call.init.body)) as Record<string, unknown>
}

describe('normalizeBaseUrl', () => {
  test('strips trailing slashes and a pasted completions path', () => {
    expect(normalizeBaseUrl('http://localhost:11434/v1/')).toBe(
      'http://localhost:11434/v1',
    )
    expect(normalizeBaseUrl('http://localhost:1234/v1/chat/completions')).toBe(
      'http://localhost:1234/v1',
    )
    expect(normalizeBaseUrl('  https://llm.example.com/v1//  ')).toBe(
      'https://llm.example.com/v1',
    )
  })

  test('an empty or missing value stays empty', () => {
    expect(normalizeBaseUrl('')).toBe('')
    expect(normalizeBaseUrl(undefined)).toBe('')
    expect(normalizeBaseUrl('   ')).toBe('')
  })
})

describe('isHttpUrl', () => {
  test('accepts http and https only', () => {
    expect(isHttpUrl('http://localhost:11434/v1')).toBe(true)
    expect(isHttpUrl('https://api.x.ai/v1')).toBe(true)
    expect(isHttpUrl('file:///etc/passwd')).toBe(false)
    expect(isHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isHttpUrl('localhost:11434')).toBe(false)
    expect(isHttpUrl('')).toBe(false)
  })
})

describe('hosted providers on the shared factory', () => {
  const HOSTED = [
    {
      name: 'xAI',
      create: () => createXaiInferencePlugin(xaiInferenceManifest),
      url: 'https://api.x.ai/v1/chat/completions',
      model: 'grok-4.7',
    },
    {
      name: 'Gemini',
      create: () => createGeminiInferencePlugin(geminiInferenceManifest),
      url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      model: 'gemini-3.8-flash',
    },
  ]

  for (const provider of HOSTED) {
    test(`${provider.name} refuses to activate without a key`, async () => {
      const plugin = provider.create()
      await expect(plugin.initialize?.({})).rejects.toThrow(/API key required/)
      await expect(plugin.initialize?.({ apiKey: '   ' })).rejects.toThrow(
        /API key required/,
      )
    })

    test(`${provider.name} sends the key only to its own API, with its default model`, async () => {
      const calls = stubFetch()
      const plugin = provider.create()
      await plugin.initialize?.({ apiKey: 'user-key' })

      const result = (await plugin.execute?.(ASK)) as { content: string }
      expect(result.content).toBe('ok')
      expect(calls).toHaveLength(1)
      expect(calls[0].url).toBe(provider.url)
      expect(header(calls[0], 'Authorization')).toBe('Bearer user-key')
      expect(body(calls[0])['model']).toBe(provider.model)
    })

    test(`${provider.name} uses the model the user set`, async () => {
      const calls = stubFetch()
      const plugin = provider.create()
      await plugin.initialize?.({ apiKey: 'user-key', model: ' custom-model ' })
      await plugin.execute?.(ASK)
      expect(body(calls[0])['model']).toBe('custom-model')
    })
  }

  test('a vendor error comes back as text, not as a thrown request', async () => {
    stubFetch(() => new Response('quota exceeded', { status: 429 }))
    const plugin = createXaiInferencePlugin(xaiInferenceManifest)
    await plugin.initialize?.({ apiKey: 'user-key' })
    const result = (await plugin.execute?.(ASK)) as { content: string }
    expect(result.content).toContain('429')
    expect(result.content).toContain('quota exceeded')
  })

  test('only ai:inference is served', async () => {
    const plugin = createXaiInferencePlugin(xaiInferenceManifest)
    await plugin.initialize?.({ apiKey: 'user-key' })
    await expect(
      plugin.execute?.({
        capability: 'ai:web-search',
        params: {},
        context: CONTEXT,
      }),
    ).rejects.toThrow(/unsupported capability/)
  })
})

describe('local or custom model', () => {
  test('activates on the default address with no key', async () => {
    const plugin = createLocalInferencePlugin(localInferenceManifest)
    await plugin.initialize?.({ baseUrl: LOCAL_INFERENCE_DEFAULT_URL })
    expect(LOCAL_INFERENCE_DEFAULT_URL).toBe('http://localhost:11434/v1')
  })

  test('refuses an address that is not http(s)', async () => {
    const plugin = createLocalInferencePlugin(localInferenceManifest)
    for (const baseUrl of ['', 'file:///etc/passwd', 'localhost:11434']) {
      await expect(plugin.initialize?.({ baseUrl })).rejects.toThrow(
        /must be an http\(s\) URL/,
      )
    }
  })

  test('has no default model, so a request without one is refused before it is sent', async () => {
    const calls = stubFetch()
    const plugin = createLocalInferencePlugin(localInferenceManifest)
    await plugin.initialize?.({ baseUrl: LOCAL_INFERENCE_DEFAULT_URL })
    await expect(plugin.execute?.(ASK)).rejects.toThrow(/no model selected/)
    await expect(plugin.getLanguageModel?.()).rejects.toThrow(
      /no model selected/,
    )
    expect(calls).toHaveLength(0)
  })

  test('requests go to the address the user set and nowhere else', async () => {
    const calls = stubFetch()
    const plugin = createLocalInferencePlugin(localInferenceManifest)
    await plugin.initialize?.({
      // Pasted with the path people copy out of server docs.
      baseUrl: 'http://192.168.1.20:1234/v1/chat/completions/',
      model: 'qwen3',
    })
    await plugin.execute?.(ASK)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('http://192.168.1.20:1234/v1/chat/completions')
    expect(body(calls[0])['model']).toBe('qwen3')
    // Keyless servers ignore the header; the placeholder is not a secret.
    expect(header(calls[0], 'Authorization')).toBe('Bearer not-needed')
  })

  test('a key is sent when the server needs one', async () => {
    const calls = stubFetch()
    const plugin = createLocalInferencePlugin(localInferenceManifest)
    await plugin.initialize?.({
      baseUrl: 'https://llm.example.com/v1',
      model: 'm',
      apiKey: 'proxy-key',
    })
    await plugin.execute?.(ASK)
    expect(header(calls[0], 'Authorization')).toBe('Bearer proxy-key')
  })
})
