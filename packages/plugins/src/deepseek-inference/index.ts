// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { deepseekModels } from '../lib/ai-models'
import { createOpenAiCompatibleInferencePlugin } from '../lib/openai-compatible-provider'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

// DeepSeek: bring-your-own-key ai:inference provider. api.deepseek.com
// reflects the request origin on both the preflight and the response, so it
// works from the hosted web terminal as well as the desktop app.
//
// Its models think unless told not to, and hand their reasoning back as
// `reasoning_content`, which has to be sent again with the next step of a tool
// loop. `@ai-sdk/openai-compatible` does that.

// The flash line carries no version in its id any more: this is V4.1 Flash,
// and `deepseek-v4-flash` (what earlier versions saved) still answers as it.
const DEFAULT_MODEL = 'deepseek-flash'

export const deepseekInferenceManifest: PluginManifest = {
  id: 'deepseek-inference',
  name: 'DeepSeek Inference',
  version: '0.1.0',
  author: 'Pairlens',
  description: 'AI inference via DeepSeek API',
  homepage: 'https://www.deepseek.com',
  icon: '/posters/deepseek-inference.png',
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
      label: 'DeepSeek API Key',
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

/** "Do not think" is a switch of its own here, not a level of effort. */
export function deepseekBody(
  body: Record<string, unknown>,
): Record<string, unknown> {
  if (body['reasoning_effort'] !== 'none') return body
  const { reasoning_effort: _effort, ...rest } = body
  return { ...rest, thinking: { type: 'disabled' } }
}

export function createDeepseekInferencePlugin(
  manifest: PluginManifest,
): PluginInstance {
  return createOpenAiCompatibleInferencePlugin(manifest, {
    name: 'deepseek',
    label: 'DeepSeek',
    baseUrl: () => 'https://api.deepseek.com/v1',
    defaultModel: DEFAULT_MODEL,
    keyRequired: true,
    models: deepseekModels,
    transformBody: deepseekBody,
  })
}
