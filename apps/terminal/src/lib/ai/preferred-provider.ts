// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which connected AI answers.
 *
 * Every bring-your-own provider declares `ai:inference` at the same priority,
 * so with two of them connected the resolver's answer is whichever was
 * installed first: Groq before OpenAI before Anthropic, for no reason a person
 * could guess. Someone who connects a second provider means to USE it.
 *
 * Capability pins cannot carry that choice. They are stored per account (a
 * signed-out profile has none), and the resolver keys them by the chart's
 * venue: with OKX on screen the query is `ai:inference|okx`, so a pin on `*`
 * never matches. So the choice lives here: one id in localStorage, per device
 * like the key it points at, and every AI call site resolves through
 * `resolveAiProvider` instead of asking the manager directly.
 *
 * The preference only ever narrows among providers that are connected right
 * now. Point it at a plugin that was uninstalled, disabled or is waiting on a
 * sealed vault and it is ignored, not an error.
 */
import { useSyncExternalStore } from 'react'

import type { PluginInstance, PluginManager } from '@pairlens/plugin-system'

const STORAGE_KEY = 'pairlens:ai.provider'

const listeners = new Set<() => void>()
let cached: string | null | undefined

function read(): string | null {
  if (cached !== undefined) return cached
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    cached = raw && raw.trim() ? raw : null
  } catch {
    cached = null
  }
  return cached
}

/** The provider the user chose on this device, or null for "whichever". */
export function getPreferredAiProvider(): string | null {
  return read()
}

export function setPreferredAiProvider(pluginId: string | null): void {
  cached = pluginId
  try {
    if (pluginId) globalThis.localStorage?.setItem(STORAGE_KEY, pluginId)
    else globalThis.localStorage?.removeItem(STORAGE_KEY)
  } catch {
    // Storage refused (private mode quota): the choice holds for this session.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Re-renders when the choice changes. */
export function usePreferredAiProvider(): string | null {
  return useSyncExternalStore(subscribe, read, () => null)
}

/** True when the plugin answers `ai:inference` with no account behind it. */
function isOwnInference(plugin: PluginInstance): boolean {
  const declaration = plugin.manifest.capabilities.find(
    (c) => c.id === 'ai:inference',
  )
  return declaration != null && !declaration.requiresAuth
}

/**
 * The slice of the manager this needs. `getActivePlugins` is optional so the
 * narrow fakes the brains are tested with (which only resolve a capability)
 * keep working: with no list to choose from, the resolver's answer stands.
 */
export type AiProviderSource = {
  getPluginForCapability: PluginManager['getPluginForCapability']
  getActivePlugins?: PluginManager['getActivePlugins']
}

/** Every connected bring-your-own model provider, in the manager's order. */
export function connectedAiProviders(
  manager: Pick<AiProviderSource, 'getActivePlugins'>,
): Array<PluginInstance> {
  return (manager.getActivePlugins?.() ?? []).filter(isOwnInference)
}

/**
 * The provider a question goes to: the user's choice when it is connected,
 * otherwise whatever the resolver picks. Null means no AI is connected.
 */
export function resolveAiProvider(
  manager: AiProviderSource,
): PluginInstance | null {
  const preferred = read()
  if (preferred) {
    const chosen = connectedAiProviders(manager).find(
      (plugin) => plugin.manifest.id === preferred,
    )
    if (chosen) return chosen
  }
  return manager.getPluginForCapability('ai:inference')
}

/** Test seam. */
export function __resetPreferredAiProviderForTests(): void {
  cached = undefined
  listeners.clear()
}
