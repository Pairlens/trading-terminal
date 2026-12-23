// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the AI surfaces need to know about ChatGPT: whether it is offered here,
 * who is signed in, which models the account has, and how to start and end a
 * sign-in.
 */
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CHATGPT_USAGE_URL,
  ChatGptRequestError,
  listChatGptModels,
} from '@pairlens/plugins/chatgpt-inference'

import type { ChatGptModel } from '@pairlens/plugins/chatgpt-inference'
import type { PluginManifest } from '@pairlens/plugin-system'

import type { ChatGptSignInOptions } from '@/lib/ai/chatgpt-sign-in'
import type { ChatGptSession } from '@/lib/ai/chatgpt-session'
import { ABOUT, toast } from '@/lib/messages'
import { ChatGptSignInError, revokeSession } from '@/lib/ai/chatgpt-oauth'
import {
  SESSION_FIELD,
  chatGptAccessToken,
  endChatGptSession,
  parseSession,
} from '@/lib/ai/chatgpt-session'
import { signInWithChatGpt } from '@/lib/ai/chatgpt-sign-in'
import {
  applyAiProviderConfig,
  connectAiProvider,
} from '@/lib/ai/connect-provider'
import { CHATGPT_PLUGIN_ID } from '@/lib/ai/provider-catalog'
import { track } from '@/lib/analytics-events'
import { queryKeys } from '@/lib/api'
import { usePairlens } from '@/lib/pairlens-provider'
import { openExternalUrl } from '@/lib/platform'
import { getLedgerEntry } from '@/lib/plugins/plugin-ledger'
import {
  getPluginSecrets,
  usePluginSecretsVersion,
} from '@/lib/plugins/plugin-secrets'

/** Set once the user has been told that their plan is what answers. */
const PLAN_NOTICE_KEY = 'pairlens:chatgpt.plan-notice'

export function planNoticeSeen(): boolean {
  return localStorage.getItem(PLAN_NOTICE_KEY) === '1'
}

export function markPlanNoticeSeen(): void {
  localStorage.setItem(PLAN_NOTICE_KEY, '1')
}

export function openChatGptUsage(): void {
  void openExternalUrl(CHATGPT_USAGE_URL)
}

/** Null in a browser build, which never installs the plugin. */
export function useChatGptManifest(): PluginManifest | null {
  const { pluginManager, pluginStateVersion } = usePairlens()
  return useMemo(
    () =>
      pluginManager
        .getInstalledPlugins()
        .find((p) => p.manifest.id === CHATGPT_PLUGIN_ID)?.manifest ?? null,
    // pluginStateVersion is the re-run trigger for the non-reactive read
    [pluginManager, pluginStateVersion],
  )
}

/** The signed-in account, or null. */
export function useChatGptAccount(): Pick<
  ChatGptSession,
  'subject' | 'email'
> | null {
  const version = usePluginSecretsVersion()
  return useMemo(
    () => parseSession(getPluginSecrets(CHATGPT_PLUGIN_ID)[SESSION_FIELD]),
    // version is the re-run trigger for the non-reactive read
    [version],
  )
}

/** The models the signed-in account may use. Fetched while it is on screen. */
export function useChatGptModels(subject: string | null) {
  return useQuery({
    queryKey: ['chatgpt-models', subject],
    enabled: subject !== null,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async (): Promise<Array<ChatGptModel>> =>
      listChatGptModels(await chatGptAccessToken()),
  })
}

/** Start a sign-in. Safe to call from a component that is about to go away. */
export function useStartChatGptSignIn() {
  const { t } = useTranslation()
  const { pluginManager, notifyPluginStateChange } = usePairlens()
  const queryClient = useQueryClient()
  const manifest = useChatGptManifest()

  return useCallback(
    async (options: ChatGptSignInOptions = {}): Promise<void> => {
      if (!manifest) return
      const failure = await signInWithChatGpt(
        options,
        async ({ session, tokens }) => {
          let models: Array<ChatGptModel>
          try {
            models = await listChatGptModels(tokens.accessToken)
          } catch (err) {
            throw refusalAsSignInError(err)
          }
          // Keep the user's own choice while the account still has it.
          const saved = getLedgerEntry(CHATGPT_PLUGIN_ID)?.config['model']
          const model = models.some((m) => m.slug === saved)
            ? saved
            : models[0]?.slug
          if (!model) {
            throw new ChatGptSignInError(
              'ineligible',
              'the account has no models',
            )
          }
          const previous = parseSession(
            getPluginSecrets(CHATGPT_PLUGIN_ID)[SESSION_FIELD],
          )
          await connectAiProvider(
            { pluginManager, notifyPluginStateChange },
            {
              manifest,
              config: { [SESSION_FIELD]: JSON.stringify(session), model },
              capability: 'ai:inference',
              method: 'oauth',
            },
          )
          // The account this one replaces must not stay signed in unseen.
          if (previous && previous.clientId !== session.clientId) {
            void revokeSession(previous)
          }
          queryClient.setQueryData(['chatgpt-models', session.subject], models)
          void queryClient.invalidateQueries({
            queryKey: queryKeys.pluginStates(),
          })
          toast.success(
            t('aiProviders.connectedToast', { provider: manifest.name }),
            ABOUT.assistant,
          )
        },
      )
      if (failure) {
        track('ai_sign_in_failed', {
          plugin_id: CHATGPT_PLUGIN_ID,
          reason: failure,
        })
      }
    },
    [manifest, pluginManager, notifyPluginStateChange, queryClient, t],
  )
}

/** The plan check happens on the first request, which is the model list. */
function refusalAsSignInError(err: unknown): unknown {
  if (!(err instanceof ChatGptRequestError)) {
    return new ChatGptSignInError('network', 'could not list the models')
  }
  if (err.status === 403) return new ChatGptSignInError('ineligible', err.code)
  return new ChatGptSignInError(
    err.status !== null && err.status >= 500 ? 'network' : 'failed',
    err.code,
  )
}

/** Change the model, leaving the sign-in alone. */
export function useSetChatGptModel() {
  const { pluginManager, notifyPluginStateChange } = usePairlens()
  const manifest = useChatGptManifest()
  return useCallback(
    async (model: string): Promise<void> => {
      if (!manifest) return
      await applyAiProviderConfig(pluginManager, manifest, { model })
      notifyPluginStateChange()
    },
    [manifest, pluginManager, notifyPluginStateChange],
  )
}

/** End the session at OpenAI, and say so if OpenAI never confirmed it. */
export function useEndChatGptSession() {
  const { t } = useTranslation()
  return useCallback(async (): Promise<void> => {
    if (!(await endChatGptSession())) {
      toast.warning(t('aiConnect.chatgpt.signOutUnconfirmed'))
    }
  }, [t])
}
