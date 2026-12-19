// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Runtime config injection for official (first-party) plugins.
 *
 * Some bundled plugins — notably `pairlens-intelligence` — talk to the Pairlens
 * App Server for instrument discovery, symbol logos, and AI inference. They learn
 * the backend URL + auth token only from the config the host passes at
 * activation; without it they fall back to the public production server, which
 * fails in local/dev/standalone setups (blank Discovery, broken logos).
 *
 * This `appServerUrl` / `authToken` / `discoverySearchAllowed` is *runtime*
 * config — it must never be persisted into the plugin ledger or the App Server
 * (it's environment-derived, not user state). Boot used to inject it inline;
 * every other activation path (UI toggles, config saves, the markets/connectors
 * view, server-state rehydrate, bundled reinstall) dropped some or all of it —
 * a reinstalled `pairlens-intelligence` came up without the deep-search consent
 * gate until the next reload. `buildActivationConfig` is now the single place
 * that assembles it, boot included, so every activation path is identical.
 */
import { chatGptAccessToken } from '@/lib/ai/chatgpt-session'
import { CHATGPT_PLUGIN_ID } from '@/lib/ai/provider-catalog'
import { appServerUrl, getSessionToken } from '@/lib/api'
import { deepSearchSetting } from '@/lib/instruments/deep-search-setting'
import { withStoredSecrets } from '@/lib/plugins/plugin-secrets'

/** Plugins that receive the host App Server URL + auth token at activation. */
const OFFICIAL_BACKEND_PLUGIN_IDS = new Set<string>([
  'pairlens-intelligence',
  'pairlens-community',
])

/** Resolve the current session token (empty string when signed out). */
export async function fetchAuthToken(): Promise<string> {
  const token = await getSessionToken()
  return typeof token === 'string' ? token : ''
}

/**
 * Build the config to pass to `pluginManager.activatePlugin(id, config)`.
 *
 * For official backend-bound plugins this injects the host `appServerUrl`, a
 * live `authToken` resolver, and the deep-search consent gate. The persisted or
 * base config can still override `appServerUrl` (e.g. a user-pointed custom
 * backend); `authToken` and `discoverySearchAllowed` are re-applied after the
 * base spread, because a persisted config must never clobber the auth accessor
 * or the privacy gate.
 *
 * For every plugin it also fills in the secret fields (an AI provider key, a
 * search key) from the secret store. Those are not in the ledger or in what
 * the server returns, so a config read from either arrives without them; a
 * config straight from a form carries the field and is used as typed. See
 * `withStoredSecrets`.
 *
 * ChatGPT is the exception: what is stored is a refresh token that works once,
 * so the plugin gets a function that answers with a live access token and
 * never the stored session. Signed out, it gets neither and refuses to start.
 */
export function buildActivationConfig(
  pluginId: string,
  baseConfig: Record<string, unknown> = {},
): Record<string, unknown> {
  const config = withStoredSecrets(pluginId, baseConfig)
  if (pluginId === CHATGPT_PLUGIN_ID) {
    const { session, ...rest } = config
    return session ? { ...rest, accessToken: chatGptAccessToken } : rest
  }
  if (!OFFICIAL_BACKEND_PLUGIN_IDS.has(pluginId)) return config
  return {
    appServerUrl,
    ...config,
    authToken: fetchAuthToken,
    // A live getter, so a settings flip applies to the very next request
    // without re-activating the plugin.
    discoverySearchAllowed: () => deepSearchSetting.get(),
  }
}
