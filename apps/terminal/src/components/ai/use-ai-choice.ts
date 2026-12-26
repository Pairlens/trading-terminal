// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Who answers, and what else each connected AI has, as hooks. */
import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'

import type { AiModel } from '@pairlens/shared/ai-models'
import type { PluginInstance } from '@pairlens/plugin-system'
import type { AiChoice } from '@/lib/ai/ai-choice'
import { configuredModel, resolveAiChoice } from '@/lib/ai/ai-choice'
import {
  connectedAiProviders,
  usePreferredAiProvider,
} from '@/lib/ai/preferred-provider'
import {
  AI_PROVIDER_INFO,
  CHATGPT_PLUGIN_ID,
  providerRank,
} from '@/lib/ai/provider-catalog'
import { classifyProviderError } from '@/lib/ai/provider-error'
import { usePairlens } from '@/lib/pairlens-provider'
import { getLedgerEntry } from '@/lib/plugins/plugin-ledger'
import { usePluginSecretsVersion } from '@/lib/plugins/plugin-secrets'
import { modelKey, useAiChoiceStore } from '@/stores/ai-choice-store'

/** Who answers this conversation. Null: no AI is connected. */
export function useAiChoice(conversation: string | null): AiChoice | null {
  const { pluginManager, pluginStateVersion } = usePairlens()
  const preferred = usePreferredAiProvider()
  const secrets = usePluginSecretsVersion()
  const saved = useAiChoiceStore()
  return useMemo(
    () => resolveAiChoice(pluginManager, conversation),
    // The rest are the re-run triggers for what the resolver reads.
    [
      pluginManager,
      conversation,
      pluginStateVersion,
      preferred,
      secrets,
      saved,
    ],
  )
}

/** The AIs that can answer, in the order the connect dialog lists them. */
export function useConnectedAis(): Array<PluginInstance> {
  const { pluginManager, pluginStateVersion } = usePairlens()
  return useMemo(
    () =>
      connectedAiProviders(pluginManager).sort(
        (a, b) => providerRank(a.manifest.id) - providerRank(b.manifest.id),
      ),
    // pluginStateVersion is the re-run trigger for the non-reactive read
    [pluginManager, pluginStateVersion],
  )
}

export type AiModelList = {
  models: Array<AiModel>
  state: 'loading' | 'failed' | 'ready'
  /** The provider refused the key: only the user can fix that. */
  rejected: boolean
  retry: () => void
}

function statusOf(error: unknown): number | null {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : null
}

/** These two answer a wrong key with 400. */
const REFUSES_WITH_400 = new Set(['gemini-inference', 'xai-inference'])

/** A refusal that says "not you", as opposed to "not now". */
function isRejection(provider: string, error: unknown): boolean {
  if (provider === CHATGPT_PLUGIN_ID) {
    // No key here, a sign-in, and it says so in words before any status.
    const kind = error ? classifyProviderError(error) : null
    return kind === 'signed-out' || kind === 'auth'
  }
  const status = statusOf(error)
  return (
    status === 401 ||
    status === 403 ||
    (status === 400 && REFUSES_WITH_400.has(provider))
  )
}

/**
 * Ask providers for their models. Every list that arrives also teaches the
 * choice store what the models in use are called and take, which is what lets
 * the chip and the next question go without a list.
 */
export function useAiModelLists(
  providers: Array<PluginInstance>,
  enabled: boolean,
): Record<string, AiModelList> {
  const secrets = usePluginSecretsVersion()
  return useQueries({
    queries: providers.map((provider) => {
      const { id } = provider.manifest
      return {
        // The settings are in the key because they decide what is listed: a
        // local server's address, a model typed by hand. No secret is.
        queryKey: [
          'ai-models',
          id,
          secrets,
          JSON.stringify(getLedgerEntry(id)?.config ?? {}),
        ],
        enabled,
        staleTime: AI_PROVIDER_INFO[id]?.local ? 30_000 : 10 * 60_000,
        retry: (count: number, error: unknown) => {
          const status = statusOf(error)
          return count < 1 && (status === null || status >= 500)
        },
        queryFn: async (): Promise<Array<AiModel>> => {
          const configured = configuredModel(provider.manifest)
          // A plugin from the store that cannot list has the one it is set to.
          const models = provider.listModels
            ? await provider.listModels()
            : configured
              ? [{ id: configured, name: configured }]
              : []
          useAiChoiceStore.getState().learn(id, models, configured)
          return models
        },
      }
    }),
    combine: (results) =>
      Object.fromEntries(
        results.map((result, index): [string, AiModelList] => [
          providers[index].manifest.id,
          {
            models: result.data ?? [],
            state: result.data
              ? 'ready'
              : result.isError && !result.isFetching
                ? 'failed'
                : 'loading',
            rejected:
              !result.data &&
              isRejection(providers[index].manifest.id, result.error),
            retry: () => void result.refetch(),
          },
        ]),
      ),
  })
}

/**
 * Fetch the list of the AI in use when nothing is known about its model yet,
 * so the chip has a name and the first question goes out with its effort.
 */
export function useLearnModel(choice: AiChoice | null): void {
  const unknown = useAiChoiceStore((state) =>
    choice
      ? !(modelKey(choice.provider.manifest.id, choice.model.id) in state.known)
      : false,
  )
  const providers = useMemo(() => (choice ? [choice.provider] : []), [choice])
  useAiModelLists(providers, unknown)
}
