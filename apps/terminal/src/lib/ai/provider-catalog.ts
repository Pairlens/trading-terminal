// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the connect flow knows about each bundled AI provider that its
 * manifest does not say: where its keys are minted, how to check one, and
 * where it sits in the list.
 *
 * Providers are still DISCOVERED from manifests (`isByokProvider`), so a
 * third-party inference plugin shows up with no entry here. It just gets the
 * defaults: its homepage as the key link, no connection check, the end of the
 * list.
 */

export type AiProviderProbe = {
  /** A cheap authenticated GET. Null config means "cannot be checked". */
  url: (config: Record<string, unknown>) => string | null
  headers: (config: Record<string, unknown>) => Record<string, string>
}

export type AiProviderInfo = {
  /** What people call it. The plugin's own title says "OpenAI Inference". */
  brand?: string
  /** Where this provider mints keys. */
  keyUrl?: string
  /** The provider has a free tier worth saying so on the row. */
  freeTier?: boolean
  /** A server the user runs themselves: no key page, different copy. */
  local?: boolean
  /** Connected by signing in, so it has a screen of its own and no key form. */
  signIn?: boolean
  probe?: AiProviderProbe
}

function bearer(config: Record<string, unknown>): Record<string, string> {
  const key = String(config['apiKey'] ?? '').trim()
  return key ? { Authorization: `Bearer ${key}` } : {}
}

function modelsAt(base: string): AiProviderProbe {
  return { url: () => `${base}/models`, headers: bearer }
}

/** Mirrors `normalizeBaseUrl` in the plugin: what the user typed, cleaned. */
export function cleanBaseUrl(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/+$/, '')
}

export const AI_PROVIDER_INFO: Record<string, AiProviderInfo> = {
  'openai-inference': {
    brand: 'OpenAI',
    keyUrl: 'https://platform.openai.com/api-keys',
    probe: modelsAt('https://api.openai.com/v1'),
  },
  'anthropic-inference': {
    brand: 'Anthropic',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    probe: {
      url: () => 'https://api.anthropic.com/v1/models',
      headers: (config) => ({
        'x-api-key': String(config['apiKey'] ?? '').trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      }),
    },
  },
  'gemini-inference': {
    brand: 'Gemini',
    keyUrl: 'https://aistudio.google.com/apikey',
    freeTier: true,
    probe: modelsAt('https://generativelanguage.googleapis.com/v1beta/openai'),
  },
  'xai-inference': {
    brand: 'xAI',
    keyUrl: 'https://console.x.ai',
    probe: modelsAt('https://api.x.ai/v1'),
  },
  'groq-inference': {
    brand: 'Groq',
    keyUrl: 'https://console.groq.com/keys',
    freeTier: true,
    probe: modelsAt('https://api.groq.com/openai/v1'),
  },
  'deepseek-inference': {
    brand: 'DeepSeek',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    probe: modelsAt('https://api.deepseek.com'),
  },
  'openrouter-inference': {
    brand: 'OpenRouter',
    keyUrl: 'https://openrouter.ai/keys',
    // `/models` is public there, so it would pass any string. `/key`
    // describes the key that asked.
    probe: { url: () => 'https://openrouter.ai/api/v1/key', headers: bearer },
  },
  'local-inference': {
    local: true,
    probe: {
      url: (config) => {
        const base = cleanBaseUrl(config['baseUrl'])
        return base ? `${base}/models` : null
      },
      headers: bearer,
    },
  },
  'chatgpt-inference': { brand: 'ChatGPT', signIn: true },
  'tavily-search': { brand: 'Tavily', keyUrl: 'https://app.tavily.com/home' },
  'exa-search': { brand: 'Exa', keyUrl: 'https://dashboard.exa.ai/api-keys' },
}

/**
 * The order key providers are listed in: the subscriptions people most often
 * already pay for first, then the free tiers, then the rest. Anything not
 * named keeps its installed order after these.
 */
const KEY_PROVIDER_ORDER = [
  'chatgpt-inference',
  'openai-inference',
  'anthropic-inference',
  'gemini-inference',
  'xai-inference',
  'groq-inference',
  'deepseek-inference',
  'openrouter-inference',
]

export function providerRank(pluginId: string): number {
  const index = KEY_PROVIDER_ORDER.indexOf(pluginId)
  return index === -1 ? KEY_PROVIDER_ORDER.length : index
}

export const OPENROUTER_PLUGIN_ID = 'openrouter-inference'
export const LOCAL_PLUGIN_ID = 'local-inference'
/** Desktop only: a browser build never installs it. */
export const CHATGPT_PLUGIN_ID = 'chatgpt-inference'
