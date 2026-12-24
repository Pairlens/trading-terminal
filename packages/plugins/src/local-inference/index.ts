// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { plainModels } from '../lib/ai-models'
import {
  createOpenAiCompatibleInferencePlugin,
  normalizeBaseUrl,
} from '../lib/openai-compatible-provider'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

// A model on the user's own machine, or any other server that speaks the
// OpenAI chat completions dialect: Ollama, LM Studio, llama.cpp, vLLM, a
// LiteLLM proxy, a company gateway. Nothing leaves the device unless the
// address the user typed points somewhere else.
//
// Two things make it different from the hosted providers:
//   - There is usually no key, so activation does not demand one.
//   - There is no universal default model. The connect flow reads the
//     server's `/models` list and fills the field in; a config saved without
//     one fails with a clear message at ask time instead of sending ''.
//
// Reaching it is the hard part, and it is the caller's environment that
// decides. The desktop app works out of the box: its CSP allows
// `http://localhost:*` and Ollama accepts the `tauri://` origin by default.
// A browser tab on https://terminal.pairlens.finance is a different origin
// to the local server, so the server has to allow it (OLLAMA_ORIGINS, or LM
// Studio's CORS switch). The connect flow tests the address before saving,
// which is where that failure is explained.

/** Ollama's OpenAI-compatible root. LM Studio's is http://localhost:1234/v1. */
export const LOCAL_INFERENCE_DEFAULT_URL = 'http://localhost:11434/v1'

export const localInferenceManifest: PluginManifest = {
  id: 'local-inference',
  name: 'Local or custom model',
  version: '0.1.0',
  author: 'Pairlens',
  description:
    'A model running on your own machine (Ollama, LM Studio) or any OpenAI-compatible server. Nothing leaves the device unless the address you set points elsewhere.',
  homepage: 'https://pairlens.finance/docs/ai-providers',
  icon: '/logo512.png',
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
    baseUrl: {
      type: 'string',
      label: 'Server address (OpenAI-compatible, ends in /v1)',
      required: true,
      default: LOCAL_INFERENCE_DEFAULT_URL,
    },
    model: {
      type: 'string',
      label: 'Model (leave empty to use the first one the server lists)',
      required: false,
    },
    apiKey: {
      type: 'secret',
      label: 'API key (only if the server asks for one)',
      required: false,
    },
  },
}

export function createLocalInferencePlugin(
  manifest: PluginManifest,
): PluginInstance {
  return createOpenAiCompatibleInferencePlugin(manifest, {
    name: 'local',
    label: 'Local model',
    baseUrl: (config) => normalizeBaseUrl(config['baseUrl']),
    defaultModel: '',
    keyRequired: false,
    // LM Studio lists its embedding models too, and they answer nothing.
    models: (rows) => plainModels(rows).filter(({ id }) => !/embed/i.test(id)),
  })
}
