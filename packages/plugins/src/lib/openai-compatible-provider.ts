// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// One factory for every `ai:inference` provider that speaks the OpenAI chat
// completions dialect: xAI, Google Gemini's compatibility endpoint, and
// whatever the user runs on their own machine (Ollama, LM Studio, vLLM,
// llama.cpp). The older bundled providers (Groq, OpenAI, DeepSeek, OpenRouter)
// each carry their own copy of this; new ones go through here so the next
// provider is a manifest and four lines, not a fifth copy.
//
// The plugin only supplies the model. The agentic loop (tools, multi-step) is
// the host's, run against `getLanguageModel()`; `execute` and `subscribe` are
// the plain completion path older surfaces still call.
import { loadOpenAiCompatible } from './ai-sdk-lazy'
import { streamOpenAiCompatible } from './inference-sse'
import type { InferenceMessage } from '@pairlens/shared/plugin-types'
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

export type OpenAiCompatibleProviderSpec = {
  /** Provider name handed to the AI SDK (shows up in its error text). */
  name: string
  /** What a person calls it, for the errors this file writes itself. */
  label: string
  /**
   * The API root, without `/chat/completions`. A function because the local
   * provider reads it from config; hosted vendors return a constant. Returns
   * '' when the config does not hold a usable URL.
   */
  baseUrl: (config: Record<string, unknown>) => string
  /** Model used when the config names none. '' means "there is no default". */
  defaultModel: string
  /**
   * Hosted vendors refuse to activate without a key, so a keyless install
   * never wins `ai:inference` resolution. A local server usually has none.
   */
  keyRequired: boolean
}

type InferenceResult = {
  content: string
  model: string
  usage: { promptTokens: number; completionTokens: number }
}

/** Strip trailing slashes and a pasted `/chat/completions` suffix. */
export function normalizeBaseUrl(raw: unknown): string {
  let url = String(raw ?? '').trim()
  if (!url) return ''
  url = url.replace(/\/+$/, '')
  url = url.replace(/\/chat\/completions$/i, '')
  return url.replace(/\/+$/, '')
}

/** True for http(s) URLs only. A `file:` or `javascript:` base is refused. */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function createOpenAiCompatibleInferencePlugin(
  manifest: PluginManifest,
  spec: OpenAiCompatibleProviderSpec,
): PluginInstance {
  let config: Record<string, unknown> = {}

  function apiKey(): string {
    return String(config['apiKey'] ?? '').trim()
  }

  /**
   * A keyless local server still gets a bearer value: the AI SDK refuses to
   * build a provider with an empty key, and Ollama and LM Studio both ignore
   * the header.
   */
  function bearer(): string {
    return apiKey() || 'not-needed'
  }

  function configuredModel(): string {
    const model = String(config['model'] ?? '').trim()
    return model || spec.defaultModel
  }

  function requireModel(): string {
    const model = configuredModel()
    if (!model) {
      throw new Error(
        `${spec.label}: no model selected. Pick one in the provider settings.`,
      )
    }
    return model
  }

  function assertInference(capability: string): void {
    if (capability !== 'ai:inference') {
      throw new Error(`${manifest.id}: unsupported capability '${capability}'`)
    }
  }

  async function execute(params: PluginExecuteParams): Promise<unknown> {
    const { capability, params: p } = params
    assertInference(capability)

    const model = requireModel()
    const messages = p['messages'] as Array<InferenceMessage>
    const temperature =
      p['temperature'] !== undefined ? Number(p['temperature']) : 0.7
    const maxTokens =
      p['maxTokens'] !== undefined ? Number(p['maxTokens']) : 1024

    try {
      const response = await fetch(`${spec.baseUrl(config)}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bearer()}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          max_tokens: maxTokens,
        }),
      })

      if (!response.ok) {
        const text = await response.text()
        return {
          content: `${spec.label} API error ${response.status}: ${text}`,
          model,
          usage: { promptTokens: 0, completionTokens: 0 },
        } satisfies InferenceResult
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>
        model?: string
        usage?: { prompt_tokens?: number; completion_tokens?: number }
      }

      return {
        content: data.choices?.[0]?.message?.content ?? '',
        model: data.model ?? model,
        usage: {
          promptTokens: data.usage?.prompt_tokens ?? 0,
          completionTokens: data.usage?.completion_tokens ?? 0,
        },
      } satisfies InferenceResult
    } catch (err) {
      return {
        content: `${manifest.id} error: ${err instanceof Error ? err.message : String(err)}`,
        model,
        usage: { promptTokens: 0, completionTokens: 0 },
      } satisfies InferenceResult
    }
  }

  function subscribe(
    params: PluginExecuteParams,
    callback: (data: unknown) => void,
  ): () => void {
    assertInference(params.capability)
    const p = params.params
    return streamOpenAiCompatible({
      url: `${spec.baseUrl(config)}/chat/completions`,
      apiKey: bearer(),
      model: requireModel(),
      messages: p['messages'] as Array<InferenceMessage>,
      temperature:
        p['temperature'] !== undefined ? Number(p['temperature']) : undefined,
      maxTokens:
        p['maxTokens'] !== undefined ? Number(p['maxTokens']) : undefined,
      onEvent: callback,
    })
  }

  // AI SDK model for the host-run agentic loop (assistant tools + research).
  async function getLanguageModel(): Promise<unknown> {
    const createOpenAICompatible = await loadOpenAiCompatible()
    return createOpenAICompatible({
      name: spec.name,
      baseURL: spec.baseUrl(config),
      apiKey: bearer(),
    }).chatModel(requireModel())
  }

  async function initialize(cfg: Record<string, unknown>): Promise<void> {
    // No network here: `initialize` runs on every launch, and a provider that
    // had to reach its vendor to activate would vanish whenever the user was
    // offline. The connect flow checks the key; this only refuses a config
    // that can never work.
    if (spec.keyRequired && String(cfg['apiKey'] ?? '').trim() === '') {
      throw new Error(
        `${spec.label} API key required: add it in the provider settings`,
      )
    }
    const base = spec.baseUrl(cfg)
    if (!base || !isHttpUrl(base)) {
      throw new Error(
        `${spec.label}: the server address must be an http(s) URL, for example http://localhost:11434/v1`,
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
    initialize,
  }
}
