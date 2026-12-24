// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { openRouterModels } from '../lib/ai-models'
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

/** OpenRouter's own name for effort, which it maps to every vendor's. */
export function openRouterBody(
  body: Record<string, unknown>,
): Record<string, unknown> {
  const { reasoning_effort: effort, ...rest } = body
  return effort === undefined ? rest : { ...rest, reasoning: { effort } }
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
    transformBody: openRouterBody,
  })
}
