// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import {
  anthropicInferenceManifest,
  createAnthropicInferencePlugin,
} from '../anthropic-inference'
import {
  createGroqInferencePlugin,
  groqInferenceManifest,
} from '../groq-inference'
import {
  createOpenaiInferencePlugin,
  openaiInferenceManifest,
} from '../openai-inference'
import {
  createDeepseekInferencePlugin,
  deepseekInferenceManifest,
} from '../deepseek-inference'
import {
  createOpenrouterInferencePlugin,
  openrouterInferenceManifest,
} from '../openrouter-inference'
import {
  createXaiInferencePlugin,
  xaiInferenceManifest,
} from '../xai-inference'
import {
  createGeminiInferencePlugin,
  geminiInferenceManifest,
} from '../gemini-inference'
import {
  chatgptInferenceManifest,
  createChatgptInferencePlugin,
} from '../chatgpt-inference'
import {
  createLocalInferencePlugin,
  localInferenceManifest,
} from '../local-inference'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

// The bundled inference plugins are all statically imported by the terminal's
// bootstrap bundle, so an AI SDK imported at their module level lands in the
// boot graph: ~600 KB (two @ai-sdk packages plus zod) downloaded by every
// visitor before deciding whether they wanted AI at all. The SDKs are loaded
// inside `getLanguageModel` instead, which is why it is async.
//
// This pins the contract from the host's side. The lazy-load itself is
// invisible to a unit test, but "returns a thenable" is the part a future
// refactor could quietly break by making the function synchronous again --
// and it would break silently, because `await` on a plain value works and the
// bundle regression only shows up in a build.

const PROVIDERS: Array<{
  name: string
  create: (manifest: PluginManifest) => PluginInstance
  manifest: PluginManifest
  /** What `initialize` is given. Defaults to a key, which is all most need. */
  config?: Record<string, unknown>
}> = [
  {
    name: 'anthropic',
    create: createAnthropicInferencePlugin,
    manifest: anthropicInferenceManifest,
  },
  {
    name: 'groq',
    create: createGroqInferencePlugin,
    manifest: groqInferenceManifest,
  },
  {
    name: 'openai',
    create: createOpenaiInferencePlugin,
    manifest: openaiInferenceManifest,
  },
  {
    name: 'deepseek',
    create: createDeepseekInferencePlugin,
    manifest: deepseekInferenceManifest,
  },
  {
    name: 'openrouter',
    create: createOpenrouterInferencePlugin,
    manifest: openrouterInferenceManifest,
  },
  {
    name: 'xai',
    create: createXaiInferencePlugin,
    manifest: xaiInferenceManifest,
  },
  {
    name: 'gemini',
    create: createGeminiInferencePlugin,
    manifest: geminiInferenceManifest,
  },
  {
    // No key and no default model: the address and the model are the config.
    name: 'local',
    create: createLocalInferencePlugin,
    manifest: localInferenceManifest,
    config: { baseUrl: 'http://localhost:11434/v1', model: 'llama3.2' },
  },
  {
    // A sign-in rather than a key: the host hands over a token source.
    name: 'chatgpt',
    create: createChatgptInferencePlugin,
    manifest: chatgptInferenceManifest,
    config: { accessToken: async () => 'token', model: 'gpt-test' },
  },
]

describe('bundled inference plugins load their AI SDK lazily', () => {
  for (const { name, create, manifest, config } of PROVIDERS) {
    test(`${name}: getLanguageModel is async and resolves to a model`, async () => {
      const plugin = create(manifest)
      await plugin.initialize?.(config ?? { apiKey: 'test-key-not-used' })

      const pending = plugin.getLanguageModel?.()
      expect(pending).toBeInstanceOf(Promise)

      const model = await pending
      // The AI SDK's LanguageModel carries these two; asserting on them
      // rather than on a class keeps this independent of the SDK version.
      expect(model).toBeTruthy()
      expect(typeof (model as { modelId?: unknown }).modelId).toBe('string')
    })
  }
})
