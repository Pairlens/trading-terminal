// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  AI_PROVIDER_INFO,
  cleanBaseUrl,
  providerRank,
} from '../provider-catalog'
import { verifyAiProvider } from '../verify-provider'

/**
 * The check that runs before a provider is saved. The rule it has to hold: a
 * clear "no" from the vendor blocks the connect, and nothing else does. A
 * wrong key that connects is the old bug; a right key that cannot be saved
 * because the user was offline for a second would be a worse one.
 */

type Seen = { url: string; headers: Record<string, string> }

function fetchAnswering(
  status: number,
  body: unknown,
  seen: Array<Seen> = [],
): typeof fetch {
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    seen.push({
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
    })
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  }) as typeof fetch
}

const failing = (() =>
  Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch

describe('verifyAiProvider: hosted vendors', () => {
  test('a working key is ok and reports the models it can use', async () => {
    const seen: Array<Seen> = []
    const outcome = await verifyAiProvider(
      'openai-inference',
      { apiKey: ' sk-user ' },
      fetchAnswering(200, { data: [{ id: 'gpt-a' }, { id: 'gpt-b' }] }, seen),
    )
    expect(outcome).toEqual({ status: 'ok', models: ['gpt-a', 'gpt-b'] })
    expect(seen).toHaveLength(1)
    expect(seen[0].url).toBe('https://api.openai.com/v1/models')
    // Trimmed, and sent as a bearer token to the vendor and nobody else.
    expect(seen[0].headers['Authorization']).toBe('Bearer sk-user')
  })

  test('401 and 403 reject, with the vendor’s own words', async () => {
    for (const status of [401, 403]) {
      const outcome = await verifyAiProvider(
        'groq-inference',
        { apiKey: 'bad' },
        fetchAnswering(status, { error: { message: 'Invalid API Key' } }),
      )
      expect(outcome).toEqual({ status: 'rejected', detail: 'Invalid API Key' })
    }
  })

  test('xAI and Gemini answer a bad key with 400, which is still a no', async () => {
    for (const id of ['xai-inference', 'gemini-inference']) {
      const outcome = await verifyAiProvider(
        id,
        { apiKey: 'bad' },
        fetchAnswering(400, { error: 'Incorrect API key provided' }),
      )
      expect(outcome).toEqual({
        status: 'rejected',
        detail: 'Incorrect API key provided',
      })
    }
  })

  test('a rejection with no readable message still rejects', async () => {
    const outcome = await verifyAiProvider(
      'deepseek-inference',
      { apiKey: 'bad' },
      fetchAnswering(401, 'nope'),
    )
    expect(outcome).toEqual({ status: 'rejected', detail: null })
  })

  test('anything else is not a verdict on the key', async () => {
    // Offline, a proxy, a rate limit, a vendor outage: the key may be fine.
    expect(
      await verifyAiProvider('openai-inference', { apiKey: 'k' }, failing),
    ).toEqual({ status: 'unverified' })
    for (const status of [429, 500, 503]) {
      expect(
        await verifyAiProvider(
          'openai-inference',
          { apiKey: 'k' },
          fetchAnswering(status, {}),
        ),
      ).toEqual({ status: 'unverified' })
    }
  })

  test('Anthropic is asked with its own header, not a bearer token', async () => {
    const seen: Array<Seen> = []
    await verifyAiProvider(
      'anthropic-inference',
      { apiKey: 'sk-ant' },
      fetchAnswering(200, { data: [] }, seen),
    )
    expect(seen[0].url).toBe('https://api.anthropic.com/v1/models')
    expect(seen[0].headers['x-api-key']).toBe('sk-ant')
    expect(seen[0].headers['Authorization']).toBeUndefined()
  })

  test('OpenRouter is asked about the key, because its model list is public', async () => {
    const seen: Array<Seen> = []
    await verifyAiProvider(
      'openrouter-inference',
      { apiKey: 'sk-or' },
      fetchAnswering(200, { data: { label: 'x' } }, seen),
    )
    expect(seen[0].url).toBe('https://openrouter.ai/api/v1/key')
  })

  test('a provider with no probe, or one we have never heard of, passes unverified', async () => {
    let called = false
    const spy = (() => {
      called = true
      return Promise.resolve(new Response('{}'))
    }) as unknown as typeof fetch
    expect(
      await verifyAiProvider('tavily-search', { apiKey: 'k' }, spy),
    ).toEqual({ status: 'unverified' })
    expect(
      await verifyAiProvider('someone-elses-plugin', { apiKey: 'k' }, spy),
    ).toEqual({ status: 'unverified' })
    expect(called).toBe(false)
  })
})

describe('verifyAiProvider: a server the user runs', () => {
  const config = { baseUrl: 'http://localhost:11434/v1/' }

  test('lists the models the server has', async () => {
    const seen: Array<Seen> = []
    const outcome = await verifyAiProvider(
      'local-inference',
      config,
      fetchAnswering(
        200,
        { data: [{ id: 'llama3.2' }, { id: 'qwen3' }] },
        seen,
      ),
    )
    expect(outcome).toEqual({ status: 'ok', models: ['llama3.2', 'qwen3'] })
    expect(seen[0].url).toBe('http://localhost:11434/v1/models')
    // No key configured, so no Authorization header is invented.
    expect(seen[0].headers['Authorization']).toBeUndefined()
  })

  test('nothing answering IS the answer', async () => {
    expect(await verifyAiProvider('local-inference', config, failing)).toEqual({
      status: 'unreachable',
    })
    expect(
      await verifyAiProvider(
        'local-inference',
        config,
        fetchAnswering(502, {}),
      ),
    ).toEqual({ status: 'unreachable' })
  })

  test('a server with no models loaded says so', async () => {
    expect(
      await verifyAiProvider(
        'local-inference',
        config,
        fetchAnswering(200, { data: [] }),
      ),
    ).toEqual({ status: 'no-models' })
  })

  test('a 400 is not read as a bad key there', async () => {
    expect(
      await verifyAiProvider(
        'local-inference',
        config,
        fetchAnswering(400, {}),
      ),
    ).toEqual({ status: 'unreachable' })
  })

  test('a server that wants a key and gets a wrong one rejects', async () => {
    expect(
      await verifyAiProvider(
        'local-inference',
        { ...config, apiKey: 'wrong' },
        fetchAnswering(401, { message: 'bad token' }),
      ),
    ).toEqual({ status: 'rejected', detail: 'bad token' })
  })

  test('no address means nothing to ask', async () => {
    expect(
      await verifyAiProvider('local-inference', { baseUrl: '  ' }, failing),
    ).toEqual({ status: 'unverified' })
  })
})

describe('provider catalog', () => {
  test('every probe goes to https, except the one the user points at their own machine', () => {
    for (const [id, info] of Object.entries(AI_PROVIDER_INFO)) {
      if (!info.probe || info.local) continue
      const url = info.probe.url({ apiKey: 'k' })
      expect(`${id}: ${url}`).toMatch(/^[a-z-]+: https:\/\//)
    }
  })

  test('cleanBaseUrl matches what the plugin itself will call', () => {
    expect(cleanBaseUrl('http://localhost:1234/v1/chat/completions/')).toBe(
      'http://localhost:1234/v1',
    )
    expect(cleanBaseUrl(undefined)).toBe('')
  })

  test('unknown providers sort after the ones we rank', () => {
    expect(providerRank('openai-inference')).toBeLessThan(
      providerRank('openrouter-inference'),
    )
    expect(providerRank('someone-elses-plugin')).toBeGreaterThan(
      providerRank('openrouter-inference'),
    )
  })
})
