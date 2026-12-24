// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { groqModels } from '../lib/ai-models'
import { createOpenAiCompatibleInferencePlugin } from '../lib/openai-compatible-provider'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

// Groq: open models on Groq's own hardware, bring your own key. Its API speaks
// the OpenAI chat completions dialect and answers CORS from any origin.

const DEFAULT_MODEL = 'llama-3.3-70b-versatile'

export const groqInferenceManifest: PluginManifest = {
  id: 'groq-inference',
  name: 'Groq Inference',
  version: '0.1.0',
  author: 'Pairlens',
  description: 'AI inference via Groq API (ultra-fast LLM completions)',
  homepage: 'https://groq.com',
  icon: '/posters/groq-inference.png',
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
      label: 'Groq API Key',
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

export function createGroqInferencePlugin(
  manifest: PluginManifest,
): PluginInstance {
  return createOpenAiCompatibleInferencePlugin(manifest, {
    name: 'groq',
    label: 'Groq',
    baseUrl: () => 'https://api.groq.com/openai/v1',
    defaultModel: DEFAULT_MODEL,
    keyRequired: true,
    models: groqModels,
  })
}
