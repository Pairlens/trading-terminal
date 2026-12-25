// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { xaiModels } from '../lib/ai-models'
import { xaiCost } from '../lib/ai-prices'
import { createOpenAiCompatibleInferencePlugin } from '../lib/openai-compatible-provider'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

// xAI (Grok): bring-your-own-key ai:inference provider. api.x.ai speaks the
// OpenAI chat completions dialect and answers CORS with `*`, so it works from
// a browser tab and the desktop webview alike.
//
// This is the API key route. A Grok or X Premium subscription is a different
// product with no published terms for outside apps, so it is not wired here.

const XAI_BASE_URL = 'https://api.x.ai/v1'
const DEFAULT_MODEL = 'grok-4.7'
/** Reads the pages of a web search. The cheapest Grok. */
const SEARCH_MODEL = 'grok-4.3'

export const xaiInferenceManifest: PluginManifest = {
  id: 'xai-inference',
  name: 'xAI (Grok)',
  version: '0.1.0',
  author: 'Pairlens',
  description:
    'Grok models through the xAI API, with your own key. Requests go straight from this device to xAI.',
  homepage: 'https://x.ai/api',
  icon: '/posters/xai-inference.png',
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
      label: 'xAI API Key',
      required: true,
    },
    model: {
      type: 'string',
      label: 'Model (any xAI model id, e.g. grok-4.7)',
      required: false,
      default: DEFAULT_MODEL,
    },
  },
}

export function createXaiInferencePlugin(
  manifest: PluginManifest,
): PluginInstance {
  return createOpenAiCompatibleInferencePlugin(manifest, {
    name: 'xai',
    label: 'xAI',
    baseUrl: () => XAI_BASE_URL,
    defaultModel: DEFAULT_MODEL,
    keyRequired: true,
    models: xaiModels,
    cost: xaiCost,
    search: {
      model: SEARCH_MODEL,
      // xAI counts rounds, and one round can hold several searches.
      body: () => ({ tools: [{ type: 'web_search' }], max_turns: 2 }),
    },
  })
}
