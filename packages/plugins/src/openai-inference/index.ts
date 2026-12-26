// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { loadOpenAi } from '../lib/ai-sdk-lazy'
import { openAiModels } from '../lib/ai-models'
import { OPENAI_PRICES, costAtListPrice } from '../lib/ai-prices'
import { createOpenAiCompatibleInferencePlugin } from '../lib/openai-compatible-provider'
import { rewrittenModel } from '../lib/rewritten-model'
import type { LanguageModelV4CallOptions } from '@ai-sdk/provider'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

// OpenAI, with the user's own API key.
//
// The assistant's loop runs on the Responses API: since GPT-5.4, chat
// completions refuses function tools together with any reasoning, and the
// assistant is nothing but function tools. Responses keeps a copy of every
// answer for 30 days unless it is told not to, so it is always told not to.

const OPENAI_BASE_URL = 'https://api.openai.com/v1'
const DEFAULT_MODEL = 'gpt-6.2-sol'
/** Reads the pages of a web search. OpenAI's cheapest that can. */
const SEARCH_MODEL = 'gpt-6-luna'

export const openaiInferenceManifest: PluginManifest = {
  id: 'openai-inference',
  name: 'OpenAI Inference',
  version: '0.1.0',
  author: 'Pairlens',
  description: 'AI inference via OpenAI API',
  homepage: 'https://openai.com',
  icon: '/posters/openai-inference.png',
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
      label: 'OpenAI API Key',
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

function withOpenAi(
  options: LanguageModelV4CallOptions,
  extra: Record<string, string | boolean | null>,
): LanguageModelV4CallOptions {
  return {
    ...options,
    providerOptions: {
      ...options.providerOptions,
      openai: { ...options.providerOptions?.['openai'], ...extra },
    },
  }
}

/**
 * OpenAI only writes out a summary of the reasoning for organizations that
 * have verified themselves. The answer needs no summary, so ask again
 * without one instead of failing the question.
 */
function withoutSummary(
  error: unknown,
  options: LanguageModelV4CallOptions,
): LanguageModelV4CallOptions | null {
  const message = error instanceof Error ? error.message : ''
  return /verified|reasoning\.summary/i.test(message)
    ? withOpenAi(options, { reasoningSummary: null })
    : null
}

export function createOpenaiInferencePlugin(
  manifest: PluginManifest,
): PluginInstance {
  return createOpenAiCompatibleInferencePlugin(manifest, {
    name: 'openai',
    label: 'OpenAI',
    baseUrl: () => OPENAI_BASE_URL,
    defaultModel: DEFAULT_MODEL,
    keyRequired: true,
    maxTokensField: 'max_completion_tokens',
    models: openAiModels,
    cost: (usage) => costAtListPrice(OPENAI_PRICES, usage),
    search: {
      model: SEARCH_MODEL,
      body: ({ small, budget }) => ({
        tools: [{ type: 'web_search' }],
        tool_choice: 'required',
        max_tool_calls: budget,
        ...(small ? { reasoning: { effort: 'low' } } : {}),
      }),
    },
    createModel: async ({ apiKey, model }) => {
      const createOpenAI = await loadOpenAi()
      return rewrittenModel(
        createOpenAI({ apiKey, baseURL: OPENAI_BASE_URL }).responses(model),
        (options) => withOpenAi(options, { store: false }),
        withoutSummary,
      )
    },
  })
}
