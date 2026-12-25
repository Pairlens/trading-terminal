// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Hooks the "connect your AI" surfaces share: who is connected, which one
 * answers, and the OpenRouter sign-in.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import type { PluginManifest } from '@pairlens/plugin-system'

import type { ByokCapability } from '@/lib/plugins/byok-providers'
import type { OpenRouterChannelMessage } from '@/lib/ai/openrouter-oauth'
import { queryKeys } from '@/lib/api'
import { isStandalone, openExternalUrl } from '@/lib/platform'
import { usePairlens } from '@/lib/pairlens-provider'
import { pluginTitle } from '@/lib/plugin-text'
import { isByokProvider } from '@/lib/plugins/byok-providers'
import { getLedgerEntry } from '@/lib/plugins/plugin-ledger'
import {
  usePluginSecretsVersion,
  withStoredSecrets,
} from '@/lib/plugins/plugin-secrets'
import { connectAiProvider } from '@/lib/ai/connect-provider'
import {
  OPENROUTER_CALLBACK_PATH,
  OPENROUTER_CHANNEL,
  OPENROUTER_PENDING_KEY,
  OpenRouterSignInError,
  beginOpenRouterSignIn,
  clearPending,
  exchangeOpenRouterCode,
  extractCode,
  openRouterStartingModel,
  readPending,
} from '@/lib/ai/openrouter-oauth'
import { OPENROUTER_PLUGIN_ID, providerRank } from '@/lib/ai/provider-catalog'
import {
  resolveAiProvider,
  usePreferredAiProvider,
} from '@/lib/ai/preferred-provider'

export type AiProviderRow = {
  manifest: PluginManifest
  /** Active in the plugin manager, which means it has a working config. */
  connected: boolean
}

/**
 * Installed providers for one AI capability that run on the user's own
 * account. Discovered from manifests, so a third-party inference or search
 * plugin installed from the store is listed with no change here.
 */
export function useAiProviders(
  capability: ByokCapability,
): Array<AiProviderRow> {
  const { pluginManager, pluginStateVersion } = usePairlens()
  return useMemo(
    () =>
      pluginManager
        .getInstalledPlugins()
        .filter((plugin) => isByokProvider(plugin.manifest, capability))
        .map((plugin) => ({
          manifest: plugin.manifest,
          connected: plugin.status === 'active',
        }))
        .sort(
          (a, b) =>
            // Connected first: on a return visit the answer to "which one am
            // I using?" should be the first row, not a hunt down the list.
            Number(b.connected) - Number(a.connected) ||
            providerRank(a.manifest.id) - providerRank(b.manifest.id),
        ),
    // pluginStateVersion is the re-run trigger; pluginManager reads are non-reactive
    [pluginManager, pluginStateVersion, capability],
  )
}

/** The provider the next question goes to, or null when none is connected. */
export function useActiveAiProvider(): PluginManifest | null {
  const { pluginManager, pluginStateVersion } = usePairlens()
  const preferred = usePreferredAiProvider()
  return useMemo(
    () => resolveAiProvider(pluginManager)?.manifest ?? null,
    // pluginStateVersion and preferred are the re-run triggers
    [pluginManager, pluginStateVersion, preferred],
  )
}

/** The model id a connected provider is set to use, for the header chip. */
export function useConfiguredModel(manifest: PluginManifest | null): string {
  const { pluginStateVersion } = usePairlens()
  const secretsVersion = usePluginSecretsVersion()
  return useMemo(() => {
    if (!manifest) return ''
    const saved = getLedgerEntry(manifest.id)?.config ?? {}
    const model = saved['model'] ?? manifest.config['model']?.default
    return typeof model === 'string' ? model.trim() : ''
    // both versions are re-run triggers for the non-reactive ledger read
  }, [manifest, pluginStateVersion, secretsVersion])
}

// ── OpenRouter sign-in ───────────────────────────────────────────────

/** Sign-ins begun in THIS tab. Only the tab that started one finishes it. */
const startedHere = new Set<string>()
/** Exchanges under way, so a double delivery cannot spend the code twice. */
const completing = new Set<string>()
/** Sign-ins this tab already took, so a repeated announcement is still acked. */
const takenHere = new Set<string>()

export type OpenRouterSignInState =
  | { phase: 'idle' }
  /** Browser: the consent tab is open and we are waiting for it. */
  | { phase: 'waiting'; url: string; blocked: boolean }
  /** Desktop: the user pastes the code OpenRouter shows. */
  | { phase: 'paste'; url: string }
  | { phase: 'finishing' }
  | { phase: 'error'; reason: 'expired' | 'failed' }

function useFinishOpenRouter(onConnected?: () => void) {
  const { t } = useTranslation()
  const { pluginManager, notifyPluginStateChange } = usePairlens()
  const queryClient = useQueryClient()

  return useCallback(
    async (code: string, verifier: string): Promise<void> => {
      const plugin = pluginManager
        .getInstalledPlugins()
        .find((p) => p.manifest.id === OPENROUTER_PLUGIN_ID)
      if (!plugin) {
        clearPending()
        throw new OpenRouterSignInError(
          'rejected',
          'OpenRouter is not installed',
        )
      }
      const key = await exchangeOpenRouterCode(code, verifier)
      // Keep a model the user already chose; a sign-in replaces the key only.
      const saved = withStoredSecrets(
        OPENROUTER_PLUGIN_ID,
        getLedgerEntry(OPENROUTER_PLUGIN_ID)?.config ?? {},
      )
      const config: Record<string, unknown> = { apiKey: key }
      if (typeof saved['model'] === 'string' && saved['model'].trim()) {
        config['model'] = saved['model']
      } else {
        const model = await openRouterStartingModel(key)
        if (model) config['model'] = model
      }
      await connectAiProvider(
        { pluginManager, notifyPluginStateChange },
        {
          manifest: plugin.manifest,
          config,
          capability: 'ai:inference',
          method: 'oauth',
        },
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.pluginStates() })
      toast.success(
        t('aiProviders.connectedToast', {
          provider: pluginTitle(plugin.manifest),
        }),
      )
      onConnected?.()
    },
    [pluginManager, notifyPluginStateChange, queryClient, onConnected, t],
  )
}

/**
 * Where a sign-in stands. Module state rather than a hook's, because the
 * click that starts one (a button on the connect card, a row in the dialog)
 * is not the component that shows its progress, and the consent tab has to be
 * opened inside that click: Safari refuses `window.open` once the handler has
 * returned.
 */
const signInListeners = new Set<() => void>()
let signInState: OpenRouterSignInState = { phase: 'idle' }
/** Held in memory too, for a browser that refuses localStorage. */
let signInVerifier: string | null = null

function setSignInState(next: OpenRouterSignInState): void {
  signInState = next
  for (const listener of signInListeners) listener()
}

function failSignIn(err: unknown): void {
  setSignInState({
    phase: 'error',
    reason:
      err instanceof OpenRouterSignInError && err.reason === 'expired'
        ? 'expired'
        : 'failed',
  })
}

export function resetOpenRouterSignIn(): void {
  signInVerifier = null
  setSignInState({ phase: 'idle' })
}

/**
 * Begin a sign-in. Call it straight from a click handler: the consent tab is
 * opened synchronously and pointed at OpenRouter once the PKCE challenge is
 * ready a moment later.
 */
export function startOpenRouterSignIn(): void {
  if (isStandalone) {
    void (async () => {
      try {
        const { url, pending } = await beginOpenRouterSignIn({})
        signInVerifier = pending.verifier
        startedHere.add(pending.state)
        setSignInState({ phase: 'paste', url })
        await openExternalUrl(url)
      } catch (err) {
        failSignIn(err)
      }
    })()
    return
  }

  // Opened before any await, so the browser still counts it as the click's
  // own window. It is cut loose from this page before it navigates.
  const tab = window.open('about:blank', '_blank')
  void (async () => {
    try {
      const { url, pending } = await beginOpenRouterSignIn({
        callbackUrl: `${window.location.origin}${OPENROUTER_CALLBACK_PATH}`,
      })
      signInVerifier = pending.verifier
      startedHere.add(pending.state)
      if (tab) {
        tab.opener = null
        tab.location.href = url
      }
      setSignInState({ phase: 'waiting', url, blocked: tab === null })
    } catch (err) {
      tab?.close()
      failSignIn(err)
    }
  })()
}

function subscribeSignIn(listener: () => void): () => void {
  signInListeners.add(listener)
  return () => signInListeners.delete(listener)
}

/** The sign-in's progress, plus the desktop "paste the code" step. */
export function useOpenRouterSignIn(onConnected?: () => void) {
  const state = useSyncExternalStore(
    subscribeSignIn,
    () => signInState,
    () => signInState,
  )
  const finish = useFinishOpenRouter(onConnected)

  /** Desktop: the pasted code (or a whole pasted callback URL). */
  const submitCode = useCallback(
    async (input: string) => {
      const code = extractCode(input)
      const verifier = signInVerifier ?? readPending()?.verifier
      if (!code || !verifier) {
        setSignInState({ phase: 'error', reason: 'expired' })
        return
      }
      setSignInState({ phase: 'finishing' })
      try {
        await finish(code, verifier)
        resetOpenRouterSignIn()
      } catch (err) {
        failSignIn(err)
      }
    },
    [finish],
  )

  return { state, submitCode }
}

/**
 * Finishes a browser sign-in. Mounted once, in the dialog host, because the
 * dialog itself may be closed (or the whole terminal freshly booted) by the
 * time the consent tab comes back.
 *
 * Two ways the code arrives:
 *   - The callback tab announces it on the channel. Only the tab that began
 *     the sign-in answers, so two open terminals cannot race for one code.
 *   - Nobody answered (the tab that began it is gone), the callback tab
 *     navigated into the terminal, and the pending record already holds the
 *     code when this mounts.
 */
export function useOpenRouterCompletion(onConnected?: () => void): void {
  const finish = useFinishOpenRouter(onConnected)
  const finishRef = useRef(finish)
  finishRef.current = finish

  useEffect(() => {
    if (isStandalone) return

    const complete = (requireStartedHere: boolean): boolean => {
      const pending = readPending()
      if (!pending?.code) return false
      if (requireStartedHere && !startedHere.has(pending.state)) return false
      if (completing.has(pending.state)) return true
      completing.add(pending.state)
      startedHere.delete(pending.state)
      takenHere.add(pending.state)
      setSignInState({ phase: 'finishing' })
      finishRef
        .current(pending.code, pending.verifier)
        .then(() => resetOpenRouterSignIn())
        .catch((err: unknown) => failSignIn(err))
        .finally(() => completing.delete(pending.state))
      return true
    }

    // Booted with a finished sign-in waiting: nobody else will take it.
    complete(false)

    const channel =
      'BroadcastChannel' in window
        ? new BroadcastChannel(OPENROUTER_CHANNEL)
        : null
    if (channel) {
      channel.onmessage = (event: MessageEvent<OpenRouterChannelMessage>) => {
        const message = event.data
        if (message.type !== 'code') return
        const mine =
          startedHere.has(message.state) || takenHere.has(message.state)
        if (!mine) return
        channel.postMessage({
          type: 'ack',
          state: message.state,
        } satisfies OpenRouterChannelMessage)
        complete(true)
      }
    }
    // No BroadcastChannel: the write to the pending record is the signal.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== OPENROUTER_PENDING_KEY) return
      if (event.newValue === null) {
        // Another tab spent the code (the consent tab took over because this
        // one did not answer in time). Stop saying "waiting".
        if (startedHere.size > 0 && completing.size === 0) {
          startedHere.clear()
          resetOpenRouterSignIn()
        }
        return
      }
      if (!channel) complete(true)
    }
    window.addEventListener('storage', onStorage)
    return () => {
      channel?.close()
      window.removeEventListener('storage', onStorage)
    }
  }, [])
}
