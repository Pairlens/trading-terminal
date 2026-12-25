// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { openRouterModels } from '../lib/ai-models'
import { openRouterCost } from '../lib/ai-prices'
import { createOpenAiCompatibleInferencePlugin } from '../lib/openai-compatible-provider'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

// OpenRouter: BYOK ai:inference provider. One key, hundreds of models (OpenAI,
// Anthropic, Google, Meta, Mistral, ...) behind an OpenAI-compatible API.
// openrouter.ai sends CORS headers, so it works from the browser and the Tauri
// webview alike.

const DEFAULT_MODEL = 'openrouter/auto'
/** Reads the pages of a web search, whoever answers the conversation. */
const SEARCH_MODEL = 'openai/gpt-6-luna'

export const openrouterInferenceManifest: PluginManifest = {
  id: 'openrouter-inference',
  name: 'OpenRouter',
  version: '0.1.0',
  author: 'Pairlens',
  description:
    'AI inference via OpenRouter: one API key for hundreds of models across providers (bring your own key)',
  homepage: 'https://openrouter.ai',
  icon: '/posters/openrouter-inference.png',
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
      label: 'OpenRouter API Key',
      required: true,
    },
    model: {
      type: 'string',
      label: 'Model (any OpenRouter model id, e.g. anthropic/claude-sonnet-4)',
      required: false,
      default: DEFAULT_MODEL,
    },
  },
}

const CACHED = { cache_control: { type: 'ephemeral' } }

/**
 * Claude caches only what it is asked to, also behind OpenRouter: the end of
 * the system prompt (tools included) and the end of the request, the same two
 * marks as the Anthropic plugin. Every other vendor there does it unasked.
 */
function withClaudeCaching(
  body: Record<string, unknown>,
): Record<string, unknown> {
  if (!/^~?anthropic\//.test(String(body['model']))) return body
  const messages = body['messages']
  return {
    ...body,
    ...CACHED,
    ...(Array.isArray(messages)
      ? {
          messages: messages.map((message) =>
            message?.role === 'system' && typeof message.content === 'string'
              ? {
                  ...message,
                  content: [{ type: 'text', text: message.content, ...CACHED }],
                }
              : message,
          ),
        }
      : {}),
  }
}

/** OpenRouter's own name for effort, which it maps to every vendor's. */
export function openRouterBody(
  body: Record<string, unknown>,
): Record<string, unknown> {
  const { reasoning_effort: effort, ...rest } = body
  return withClaudeCaching(
    effort === undefined ? rest : { ...rest, reasoning: { effort } },
  )
}

export function createOpenrouterInferencePlugin(
  manifest: PluginManifest,
): PluginInstance {
  return createOpenAiCompatibleInferencePlugin(manifest, {
    name: 'openrouter',
    label: 'OpenRouter',
    baseUrl: () => 'https://openrouter.ai/api/v1',
    defaultModel: DEFAULT_MODEL,
    keyRequired: true,
    models: openRouterModels,
    cost: openRouterCost,
    transformBody: openRouterBody,
    search: {
      model: SEARCH_MODEL,
      body: ({ small, budget }) => ({
        tools: [{ type: 'openrouter:web_search' }],
        max_tool_calls: budget,
        ...(small ? { reasoning: { effort: 'low' } } : {}),
      }),
    },
  })
}
