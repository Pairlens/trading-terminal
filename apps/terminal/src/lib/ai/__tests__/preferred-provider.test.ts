// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '../../security/vault/__tests__/test-globals'
import type { PluginInstance } from '@pairlens/plugin-system'

const storage = installBrowserGlobals()

const {
  __resetPreferredAiProviderForTests,
  connectedAiProviders,
  getPreferredAiProvider,
  resolveAiProvider,
  setPreferredAiProvider,
} = await import('../preferred-provider')

/**
 * "Which connected AI answers." Two providers at the same priority resolve to
 * whichever was installed first, so the user's choice has to win over that,
 * and has to stop winning the moment the chosen provider is not usable.
 */

function plugin(
  id: string,
  capability: { id: string; requiresAuth?: boolean } = { id: 'ai:inference' },
): PluginInstance {
  return {
    manifest: {
      id,
      name: id,
      version: '0.0.0',
      author: 't',
      description: '',
      capabilities: [
        { singleton: false, markets: ['*'], priority: 10, ...capability },
      ],
      config: {},
    },
    status: 'active',
    config: {},
  } as unknown as PluginInstance
}

const groq = plugin('groq-inference')
const openai = plugin('openai-inference')
const hosted = plugin('pairlens-intelligence', {
  id: 'ai:inference',
  requiresAuth: true,
})
const search = plugin('tavily-search', { id: 'ai:web-search' })

/** A manager whose resolver always answers with the first active provider. */
function manager(active: Array<PluginInstance>) {
  return {
    getActivePlugins: () => active,
    getPluginForCapability: () =>
      active.find((p) =>
        p.manifest.capabilities.some((c) => c.id === 'ai:inference'),
      ) ?? null,
  }
}

beforeEach(() => {
  storage.clear()
  __resetPreferredAiProviderForTests()
})

describe('resolveAiProvider', () => {
  test('with no choice made, the resolver decides', () => {
    expect(resolveAiProvider(manager([groq, openai]))?.manifest.id).toBe(
      'groq-inference',
    )
  })

  test('the chosen provider answers, whatever the install order', () => {
    setPreferredAiProvider('openai-inference')
    expect(resolveAiProvider(manager([groq, openai]))?.manifest.id).toBe(
      'openai-inference',
    )
  })

  test('a choice that is no longer connected is ignored, not an error', () => {
    setPreferredAiProvider('openai-inference')
    // Uninstalled, disabled, or waiting on a sealed vault: not active.
    expect(resolveAiProvider(manager([groq]))?.manifest.id).toBe(
      'groq-inference',
    )
    // And it comes back by itself once the provider does.
    expect(resolveAiProvider(manager([groq, openai]))?.manifest.id).toBe(
      'openai-inference',
    )
  })

  test('nothing connected is null: the caller says "connect your AI"', () => {
    setPreferredAiProvider('openai-inference')
    expect(resolveAiProvider(manager([]))).toBeNull()
    expect(resolveAiProvider(manager([search]))).toBeNull()
  })

  test('the choice can only name a provider on the user’s own account', () => {
    // A plan-gated provider is never selectable this way: the resolver's
    // access rules are the only route to it.
    setPreferredAiProvider('pairlens-intelligence')
    expect(resolveAiProvider(manager([groq, hosted]))?.manifest.id).toBe(
      'groq-inference',
    )
  })

  test('a narrow manager with no plugin list still resolves', () => {
    // The brains are tested against fakes that only resolve a capability.
    setPreferredAiProvider('openai-inference')
    expect(
      resolveAiProvider({ getPluginForCapability: () => groq })?.manifest.id,
    ).toBe('groq-inference')
  })
})

describe('connectedAiProviders', () => {
  test('lists own-account model providers only', () => {
    expect(
      connectedAiProviders(manager([groq, hosted, search, openai])).map(
        (p) => p.manifest.id,
      ),
    ).toEqual(['groq-inference', 'openai-inference'])
  })
})

describe('the stored choice', () => {
  test('is one id on this device, and clears', () => {
    expect(getPreferredAiProvider()).toBeNull()
    setPreferredAiProvider('openai-inference')
    expect(getPreferredAiProvider()).toBe('openai-inference')
    expect(storage.getItem('pairlens:ai.provider')).toBe('openai-inference')

    setPreferredAiProvider(null)
    expect(getPreferredAiProvider()).toBeNull()
    expect(storage.getItem('pairlens:ai.provider')).toBeNull()
  })

  test('survives a reload', () => {
    storage.setItem('pairlens:ai.provider', 'openai-inference')
    __resetPreferredAiProviderForTests()
    expect(getPreferredAiProvider()).toBe('openai-inference')
  })
})
