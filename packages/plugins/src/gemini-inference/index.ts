// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { geminiModels } from '../lib/ai-models'
import { createOpenAiCompatibleInferencePlugin } from '../lib/openai-compatible-provider'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

// Google Gemini: bring-your-own-key ai:inference provider, through Gemini's
// OpenAI compatibility endpoint. The key comes from Google AI Studio, which
// has a free tier, so this is the one bundled provider a person can try
// without a card. The endpoint reflects the request origin, so it works from
// a browser tab and the desktop webview alike.
//
// Tool calls on Gemini 3 models carry a thought signature that has to be sent
// back on the next step. `@ai-sdk/openai-compatible` round-trips it
// (`extra_content.google.thought_signature`), which is what lets the
// assistant's multi-step loop run here at all. Keep that in mind before
// swapping the SDK underneath this plugin.
//
// This is the API key route. A Google AI Pro or Ultra subscription is a
// different product and is not usable from outside tools.

const GEMINI_BASE_URL =
  'https://generativelanguage.googleapis.com/v1beta/openai'
const DEFAULT_MODEL = 'gemini-3.8-flash'

export const geminiInferenceManifest: PluginManifest = {
  id: 'gemini-inference',
  name: 'Google Gemini',
  version: '0.1.0',
  author: 'Pairlens',
  description:
    'Gemini models through the Gemini API, with your own key from Google AI Studio (free tier available). Requests go straight from this device to Google.',
  homepage: 'https://ai.google.dev',
  icon: '/posters/gemini-inference.png',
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
      label: 'Gemini API Key',
      required: true,
    },
    model: {
      type: 'string',
      label: 'Model (any Gemini model id, e.g. gemini-3.8-flash)',
      required: false,
      default: DEFAULT_MODEL,
    },
  },
}

export function createGeminiInferencePlugin(
  manifest: PluginManifest,
): PluginInstance {
  return createOpenAiCompatibleInferencePlugin(manifest, {
    name: 'gemini',
    label: 'Gemini',
    baseUrl: () => GEMINI_BASE_URL,
    defaultModel: DEFAULT_MODEL,
    keyRequired: true,
    models: geminiModels,
  })
}
