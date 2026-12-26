// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { anthropicModels, parseClaudeId } from '../lib/ai-models'
import { ANTHROPIC_PRICES, costAtListPrice } from '../lib/ai-prices'
import { loadAnthropic } from '../lib/ai-sdk-lazy'
import { streamAnthropic } from '../lib/inference-sse'
import { fetchModelRows } from '../lib/model-list'
import { rewrittenModel } from '../lib/rewritten-model'
import { searchWithAnthropic } from '../lib/vendor-web-search'
import type { LanguageModelV4CallOptions } from '@ai-sdk/provider'
import type { AiModel } from '@pairlens/shared/ai-models'
import type { InferenceMessage } from '@pairlens/shared/plugin-types'
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

const DEFAULT_MODEL = 'claude-opus-5-6'
/** Reads the pages of a web search, whichever Claude answers. */
const SEARCH_MODEL = 'claude-haiku-5-5'
/**
 * The API insists on a limit, and thinking counts towards it: a tight one is
 * spent before the first word of the answer.
 */
const DEFAULT_MAX_TOKENS = 16_000

export const anthropicInferenceManifest: PluginManifest = {
  id: 'anthropic-inference',
  name: 'Anthropic Inference',
  version: '0.1.0',
  author: 'Pairlens',
  description: 'AI inference via Anthropic Claude API',
  homepage: 'https://anthropic.com',
  icon: '/posters/anthropic-inference.png',
  metadata: { family: 'ai-byok' },
  capabilities: [
    {
      id: 'ai:inference',
      singleton: false,
      markets: ['*'],
      priority: 10,
      streaming: false,
    },
  ],
  config: {
    apiKey: {
      type: 'secret',
      label: 'Anthropic API Key',
      required: true,
    },
    model: {
      type: 'string',
      label: 'Model',
      required: false,
      default: DEFAULT_MODEL,
    },
  },
}

type ChatMessage = {
  role: 'user' | 'assistant'
  content: string
}

type InferenceResult = {
  content: string
  model: string
  usage: {
    promptTokens: number
    completionTokens: number
  }
}

/**
 * From these versions on, a thinking block belongs to the exact conversation
 * that produced it. Sent back after a different system prompt or tool list, it
 * is a 400.
 */
function bindsThinking(id: string): boolean {
  const parsed = parseClaudeId(id)
  if (!parsed) return false
  const { family, version } = parsed
  return version >= (family === 'fable' || family === 'mythos' ? 5001 : 5005)
}

/**
 * A conversation keeps its beginning, but its tool list can still grow (a
 * chart opens, a job needs a set of tools) and a reload forgets which screen a
 * question was asked over. So ask for the other behaviour: leave out the
 * blocks that no longer fit and answer.
 */
function withLooseThinking(
  options: LanguageModelV4CallOptions,
): LanguageModelV4CallOptions {
  return {
    ...options,
    providerOptions: {
      ...options.providerOptions,
      anthropic: {
        ...options.providerOptions?.['anthropic'],
        thinking: {
          type: 'adaptive',
          display: 'summarized',
          blockBinding: { prefixMismatchBehavior: 'drop_block' },
        },
      },
    },
  }
}

const CACHED = { cacheControl: { type: 'ephemeral' } }

/**
 * Claude only caches what it is asked to. Two marks: the end of the system
 * prompt, which covers the tools in front of it and outlives any one
 * conversation, and the end of the request, which moves along as the
 * conversation grows. Reading it back costs a tenth of the price or less;
 * without the marks a run of ten steps pays for its beginning ten times.
 */
function withCaching(
  options: LanguageModelV4CallOptions,
): LanguageModelV4CallOptions {
  const lastSystem = options.prompt
    .map(({ role }) => role)
    .lastIndexOf('system')
  return {
    ...options,
    prompt: options.prompt.map((message, index) =>
      index === lastSystem
        ? {
            ...message,
            providerOptions: {
              ...message.providerOptions,
              anthropic: {
                ...message.providerOptions?.['anthropic'],
                ...CACHED,
              },
            },
          }
        : message,
    ),
    providerOptions: {
      ...options.providerOptions,
      anthropic: { ...options.providerOptions?.['anthropic'], ...CACHED },
    },
  }
}

export function createAnthropicInferencePlugin(
  manifest: PluginManifest,
): PluginInstance {
  let config: Record<string, unknown> = {}

  function configuredModel(): string {
    return String(config['model'] ?? '').trim() || DEFAULT_MODEL
  }

  async function execute(params: PluginExecuteParams): Promise<unknown> {
    const { capability, params: p } = params

    if (capability !== 'ai:inference') {
      throw new Error(
        `anthropic-inference: unsupported capability '${capability}'`,
      )
    }

    const apiKey = String(config['apiKey'] ?? '')
    const model = configuredModel()
    const rawMessages = p['messages'] as Array<{
      role: string
      content: string
    }>
    const maxTokens =
      p['maxTokens'] !== undefined ? Number(p['maxTokens']) : DEFAULT_MAX_TOKENS

    // Anthropic separates system prompt from messages
    const systemMessages = rawMessages.filter((m) => m.role === 'system')
    const conversationMessages = rawMessages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })) as Array<ChatMessage>

    const systemPrompt = systemMessages.map((m) => m.content).join('\n')

    try {
      const body: Record<string, unknown> = {
        model,
        max_tokens: maxTokens,
        messages: conversationMessages,
      }
      if (systemPrompt.length > 0) {
        body['system'] = systemPrompt
      }

      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          // Required for direct browser access with a user-provided key
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify(body),
      })

      if (!response.ok) {
        const text = await response.text()
        return {
          content: `Anthropic API error ${response.status}: ${text}`,
          model,
          usage: { promptTokens: 0, completionTokens: 0 },
        } satisfies InferenceResult
      }

      const data = (await response.json()) as {
        content: Array<{ type: string; text: string }>
        model: string
        usage: { input_tokens: number; output_tokens: number }
      }

      const textBlock = data.content.find((b) => b.type === 'text')
      const content = textBlock?.text ?? ''
      return {
        content,
        model: data.model,
        usage: {
          promptTokens: data.usage.input_tokens,
          completionTokens: data.usage.output_tokens,
        },
      } satisfies InferenceResult
    } catch (err) {
      return {
        content: `anthropic-inference error: ${err instanceof Error ? err.message : String(err)}`,
        model,
        usage: { promptTokens: 0, completionTokens: 0 },
      } satisfies InferenceResult
    }
  }

  function subscribe(
    params: PluginExecuteParams,
    callback: (data: unknown) => void,
  ): () => void {
    if (params.capability !== 'ai:inference') {
      throw new Error(
        `anthropic-inference: unsupported capability '${params.capability}'`,
      )
    }
    const p = params.params
    return streamAnthropic({
      apiKey: String(config['apiKey'] ?? ''),
      model: configuredModel(),
      messages: p['messages'] as Array<InferenceMessage>,
      maxTokens:
        p['maxTokens'] !== undefined
          ? Number(p['maxTokens'])
          : DEFAULT_MAX_TOKENS,
      onEvent: callback,
    })
  }

  // AI SDK model for the host-run agentic loop (tools, multi-step). The
  // extra header opts into direct browser/webview access with a user key.
  async function getLanguageModel(
    _purpose?: 'chat' | 'research',
    choice?: { model?: string },
  ): Promise<unknown> {
    const createAnthropic = await loadAnthropic()
    const id = choice?.model?.trim() || configuredModel()
    const model = createAnthropic({
      apiKey: String(config['apiKey'] ?? ''),
      headers: { 'anthropic-dangerous-direct-browser-access': 'true' },
    })(id)
    return rewrittenModel(model, (options) =>
      withCaching(bindsThinking(id) ? withLooseThinking(options) : options),
    )
  }

  const searchWeb: PluginInstance['searchWeb'] = (request, options) =>
    searchWithAnthropic(
      {
        label: 'Anthropic',
        url: 'https://api.anthropic.com/v1/messages',
        headers: {
          'x-api-key': String(config['apiKey'] ?? ''),
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        signal: options?.signal,
      },
      request,
      [SEARCH_MODEL, options?.model?.trim() || configuredModel()],
    )

  async function listModels(): Promise<Array<AiModel>> {
    return anthropicModels(
      await fetchModelRows('https://api.anthropic.com/v1/models?limit=1000', {
        'x-api-key': String(config['apiKey'] ?? ''),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      }),
    )
  }

  async function initialize(cfg: Record<string, unknown>): Promise<void> {
    // Without a key every request fails — refuse to activate so a keyless
    // install never wins ai:inference resolution or grants the copilot gate
    if (String(cfg['apiKey'] ?? '').trim() === '') {
      throw new Error(
        'Anthropic API key required: add it in the plugin settings',
      )
    }
    config = cfg
  }

  return {
    manifest,
    status: 'installed',
    config,
    execute,
    subscribe,
    getLanguageModel,
    listModels,
    searchWeb,
    costOf: (usage) => costAtListPrice(ANTHROPIC_PRICES, usage),
    initialize,
  }
}
