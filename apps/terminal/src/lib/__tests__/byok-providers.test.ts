// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  HOSTED_AI_CAPABILITIES,
  pairlensIntelligenceHostedAiManifest,
} from '@pairlens/plugins/all'
import type { PluginManifest } from '@pairlens/plugin-system'
import { BOOTSTRAP_PLUGINS } from '@/lib/plugins/bootstrap-bundle'
import { isByokProvider } from '@/lib/plugins/byok-providers'

/**
 * The "Connect your AI" dialog offers exactly the providers this predicate
 * accepts. Walking the real bundled manifests is the point: a
 * `requiresAuth: true` slipped onto a BYOK connector would silently drop it
 * from the wizard and leave those users staring at a sign-in wall they do not
 * need, and the reverse would offer a key field for a provider that has
 * nowhere to put one.
 */
const byId = new Map(BOOTSTRAP_PLUGINS.map((p) => [p.manifest.id, p.manifest]))

function manifest(id: string): PluginManifest {
  const found = byId.get(id)
  if (!found) throw new Error(`bootstrap plugin '${id}' is no longer bundled`)
  return found
}

/** Providers that need a key pasted (or, for OpenRouter, signed in for). */
const KEYED_INFERENCE = [
  'groq-inference',
  'openai-inference',
  'deepseek-inference',
  'anthropic-inference',
  'openrouter-inference',
  'xai-inference',
  'gemini-inference',
]
/** A model on the user's own machine: an address, and a key only if set. */
const LOCAL_INFERENCE = 'local-inference'
const INFERENCE = [...KEYED_INFERENCE, LOCAL_INFERENCE]
const SEARCH = ['tavily-search', 'exa-search']

describe('isByokProvider', () => {
  for (const id of INFERENCE) {
    test(`${id} is offered as a bring-your-own-key model provider`, () => {
      expect(isByokProvider(manifest(id), 'ai:inference')).toBe(true)
      // An inference plugin must not turn up in the web-search step.
      expect(isByokProvider(manifest(id), 'ai:web-search')).toBe(false)
    })
  }

  for (const id of SEARCH) {
    test(`${id} is offered as a bring-your-own-key search provider`, () => {
      expect(isByokProvider(manifest(id), 'ai:web-search')).toBe(true)
      expect(isByokProvider(manifest(id), 'ai:inference')).toBe(false)
    })
  }

  for (const id of [...KEYED_INFERENCE, ...SEARCH]) {
    test(`${id} declares a required secret to paste`, () => {
      const fields = Object.values(manifest(id).config)
      expect(
        fields.some((field) => field.type === 'secret' && field.required),
      ).toBe(true)
    })
  }

  test('the local provider needs an address and no key', () => {
    const config = manifest(LOCAL_INFERENCE).config
    expect(config['baseUrl']?.required).toBe(true)
    // Ollama and LM Studio take no key; a proxy in front of one might.
    expect(config['apiKey']?.type).toBe('secret')
    expect(config['apiKey']?.required ?? false).toBe(false)
    // No default model: which ones exist is the server's to say.
    expect(config['model']?.required ?? false).toBe(false)
  })

  test('the stock bundle ships no hosted AI at all', () => {
    // Hosted inference is opt-in per deployment (`lib/hosted-ai`). A default
    // build must not declare it: with nothing connected the assistant's
    // answer is "connect your AI", never "sign in" or a price.
    const cloud = manifest('pairlens-intelligence')
    expect(
      cloud.capabilities.some(
        (c) => c.id === 'ai:inference' || c.id === 'ai:web-search',
      ),
    ).toBe(false)
    expect(cloud.accessLevels).toBeUndefined()
    // What it still serves is free and needs no account.
    expect(cloud.capabilities.every((c) => !c.requiresAuth)).toBe(true)
    expect(cloud.capabilities.map((c) => c.id)).toEqual([
      'market-data:discovery',
      'market-data:discovery:search',
      'market-data:symbol-logo',
      'market-data:liquidations',
    ])
  })

  test('the opt-in hosted variant is plan-gated on both capabilities, not BYOK', () => {
    const hosted = pairlensIntelligenceHostedAiManifest
    expect(hosted.id).toBe('pairlens-intelligence')
    expect(isByokProvider(hosted, 'ai:inference')).toBe(false)
    expect(isByokProvider(hosted, 'ai:web-search')).toBe(false)
    for (const capability of HOSTED_AI_CAPABILITIES) {
      expect(capability.requiresAuth).toBe(true)
      expect(capability.requiredAccessLevel).toBe('intelligence')
      // A fallback even when present: every connected provider outranks it.
      expect(capability.priority).toBe(90)
    }
    // Everything the default manifest serves is still there.
    expect(hosted.capabilities.length).toBe(
      manifest('pairlens-intelligence').capabilities.length +
        HOSTED_AI_CAPABILITIES.length,
    )
  })

  test('a plugin without an AI capability is not a provider', () => {
    expect(isByokProvider(manifest('pairlens-core'), 'ai:inference')).toBe(
      false,
    )
    expect(isByokProvider(manifest('pairlens-core'), 'ai:web-search')).toBe(
      false,
    )
  })

  test('every bundled AI provider is bring-your-own', () => {
    const providers = BOOTSTRAP_PLUGINS.filter((p) =>
      p.manifest.capabilities.some(
        (c) => c.id === 'ai:inference' || c.id === 'ai:web-search',
      ),
    )
    expect(providers.map((p) => p.manifest.id).sort()).toEqual(
      [...INFERENCE, ...SEARCH].sort(),
    )
    for (const provider of providers) {
      for (const capability of provider.manifest.capabilities) {
        expect(capability.requiresAuth ?? false).toBe(false)
      }
    }
  })
})
