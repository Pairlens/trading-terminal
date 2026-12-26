// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, describe, expect, test } from 'bun:test'
import {
  ANTHROPIC_PRICES,
  OPENAI_PRICES,
  costAtListPrice,
  openRouterCost,
  xaiCost,
} from '../lib/ai-prices'
import {
  createLocalInferencePlugin,
  localInferenceManifest,
} from '../local-inference'
import {
  createOpenrouterInferencePlugin,
  openrouterInferenceManifest,
} from '../openrouter-inference'
import {
  createXaiInferencePlugin,
  xaiInferenceManifest,
} from '../xai-inference'
import type { AiRequestUsage } from '@pairlens/shared/ai-models'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { LanguageModelV4, LanguageModelV4Usage } from '@ai-sdk/provider'

const M = 1_000_000

const used = (over: Partial<AiRequestUsage>): AiRequestUsage => ({
  model: 'claude-opus-5-6',
  input: 0,
  cached: 0,
  cacheWrite: 0,
  output: 0,
  ...over,
})

const claude = (over: Partial<AiRequestUsage>) =>
  costAtListPrice(ANTHROPIC_PRICES, used(over))?.usd
const openAi = (over: Partial<AiRequestUsage>) =>
  costAtListPrice(OPENAI_PRICES, used({ model: 'gpt-6.2-sol', ...over }))?.usd

describe('at list price', () => {
  test('what was in the cache already is not charged as new', () => {
    // 100K read: 10K new at $4, 80K cached at $0.20, 10K written at $5.
    expect(
      claude({
        input: 100_000,
        cached: 80_000,
        cacheWrite: 10_000,
        output: 1_000,
      }),
    ).toBeCloseTo(0.04 + 0.016 + 0.05 + 0.02, 10)
  })

  test('a long request costs more, all of it', () => {
    expect(openAi({ input: 272_000 })).toBeCloseTo(0.272 * 2, 10)
    expect(openAi({ input: 300_000, output: 10_000 })).toBeCloseTo(
      0.3 * 4 + 0.01 * 15,
      10,
    )
    expect(claude({ model: 'claude-haiku-5-5', input: 200_000 })).toBeCloseTo(
      0.2 * 0.5,
      10,
    )
  })

  test('a pinned version is the same model', () => {
    expect(claude({ model: 'claude-haiku-4-5-20251001', input: M })).toBe(1)
    expect(openAi({ model: 'gpt-6-luna-2026-07-01', input: 100_000 })).toBe(
      0.01,
    )
  })

  test('a model that is not in the list has no price', () => {
    for (const model of ['claude-opus-9', 'gpt-6.2-sol-pro', 'constructor', ''])
      expect(claude({ model, input: M })).toBeUndefined()
  })
})

describe('off the bill', () => {
  test("OpenRouter: the fee and the vendor's part on the user's own key", () => {
    const cost = (raw: Record<string, unknown>) => openRouterCost(used({ raw }))
    expect(cost({ cost: 0.0123 })).toEqual({ usd: 0.0123, estimated: false })
    expect(
      cost({
        cost: 0.001,
        is_byok: true,
        cost_details: { upstream_inference_cost: 0.02 },
      })?.usd,
    ).toBeCloseTo(0.021, 10)
    expect(cost({ cost: 0.001, is_byok: true })).toBeNull()
    expect(cost({})).toBeNull()
    expect(cost({ cost: '1' })).toBeNull()
  })

  test('xAI: ten-billionths of a dollar', () => {
    expect(xaiCost(used({ raw: { cost_in_usd_ticks: 37_756_000 } }))).toEqual({
      usd: 0.0037756,
      estimated: false,
    })
    expect(xaiCost(used({}))).toBeNull()
  })
})

// The bill rides in fields the AI SDK knows nothing about, at the end of a
// stream that has to ask for it. So this goes through the real thing.
describe('through a stream', () => {
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  async function stream(
    plugin: PluginInstance,
    config: Record<string, unknown>,
    usage: Record<string, unknown>,
  ) {
    let sent: Record<string, unknown> = {}
    globalThis.fetch = ((_: RequestInfo | URL, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body))
      const chunk = (part: Record<string, unknown>) =>
        `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'm', ...part })}\n\n`
      return Promise.resolve(
        new Response(
          chunk({ choices: [{ index: 0, delta: { content: 'Hi' } }] }) +
            chunk({
              choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
            }) +
            chunk({ choices: [], usage }) +
            'data: [DONE]\n\n',
          { headers: { 'content-type': 'text/event-stream' } },
        ),
      )
    }) as typeof fetch
    await plugin.initialize?.(config)
    const model = (await plugin.getLanguageModel?.('chat')) as LanguageModelV4
    const { stream: parts } = await model.doStream({
      prompt: [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }],
    })
    let total: LanguageModelV4Usage | undefined
    for await (const part of parts)
      if (part.type === 'finish') total = part.usage
    return {
      asked: sent['stream_options'],
      total,
      cost: plugin.costOf?.(used({ raw: total?.raw })),
    }
  }

  const TOKENS = {
    prompt_tokens: 1200,
    completion_tokens: 30,
    total_tokens: 1230,
    prompt_tokens_details: { cached_tokens: 1000 },
  }

  test('OpenRouter', async () => {
    const { asked, total, cost } = await stream(
      createOpenrouterInferencePlugin(openrouterInferenceManifest),
      { apiKey: 'k' },
      { ...TOKENS, cost: 0.0042, is_byok: false },
    )
    expect(asked).toEqual({ include_usage: true })
    expect(total?.inputTokens.total).toBe(1200)
    expect(total?.inputTokens.cacheRead).toBe(1000)
    expect(cost).toEqual({ usd: 0.0042, estimated: false })
  })

  test('xAI', async () => {
    const { cost } = await stream(
      createXaiInferencePlugin(xaiInferenceManifest),
      { apiKey: 'k' },
      { ...TOKENS, cost_in_usd_ticks: 5_000_000 },
    )
    expect(cost).toEqual({ usd: 0.0005, estimated: false })
  })

  test('a model on this computer counts tokens and names no price', async () => {
    const plugin = createLocalInferencePlugin(localInferenceManifest)
    const { asked, total } = await stream(
      plugin,
      { baseUrl: 'http://localhost:11434/v1', model: 'm' },
      TOKENS,
    )
    expect(asked).toEqual({ include_usage: true })
    expect(total?.outputTokens.total).toBe(30)
    expect(plugin.costOf).toBeUndefined()
  })
})
