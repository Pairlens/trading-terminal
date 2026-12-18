// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Turning an AI provider on, in one place.
 *
 * A pasted key, the OpenRouter sign-in and a local server all end the same
 * way, and all three used to be (or would have become) their own copy of it:
 * activate the plugin, enable it in the device ledger, put the secret in the
 * secret store and everything else in the ledger, tell the App Server what is
 * left, and make this provider the one that answers.
 *
 * Order matters. Activation comes first because it is the step that can
 * refuse (a blank key, a bad address), and nothing may be written for a
 * provider that never came up. The secret goes to the store before the server
 * hears anything, and what the server hears has the secret stripped.
 */
import { setPreferredAiProvider } from './preferred-provider'
import type { PluginManager, PluginManifest } from '@pairlens/plugin-system'

import type { AiConnectMethod } from '@/lib/analytics-events'
import type { ByokCapability } from '@/lib/plugins/byok-providers'
import { api } from '@/lib/api'
import { track } from '@/lib/analytics-events'
import { buildActivationConfig } from '@/lib/plugins/official-config'
import { setLedgerEnabled } from '@/lib/plugins/plugin-ledger'
import { persistPluginConfig } from '@/lib/plugins/plugin-secrets'

export type ConnectAiProviderInput = {
  manifest: PluginManifest
  /** The whole config, secrets included, exactly as the form holds it. */
  config: Record<string, unknown>
  capability: ByokCapability
  method: AiConnectMethod
}

export async function connectAiProvider(
  host: {
    pluginManager: PluginManager
    notifyPluginStateChange: () => void
  },
  { manifest, config, capability, method }: ConnectAiProviderInput,
): Promise<void> {
  const { pluginManager } = host
  const id = manifest.id

  // Re-activation is a deactivate/activate pair: `initialize` is what reads
  // the key, and it only runs on activate.
  const running = pluginManager
    .getActivePlugins()
    .some((plugin) => plugin.manifest.id === id)
  if (running) await pluginManager.deactivatePlugin(id)

  await pluginManager.activatePlugin(id, buildActivationConfig(id, config))
  setLedgerEnabled(id, true)

  // The key goes to the keychain, the vault or this device's own store; only
  // the rest is written to the ledger and offered to sync.
  const synced = await persistPluginConfig(id, config)
  void api
    .setPluginState({ pluginId: id, enabled: true, config: synced })
    .catch(() => {
      // Offline or signed out: the device ledger already has it.
    })

  // Someone who connects a second model means to use it.
  if (capability === 'ai:inference') setPreferredAiProvider(id)

  host.notifyPluginStateChange()
  track('ai_provider_connected', { plugin_id: id, capability, method })
}
