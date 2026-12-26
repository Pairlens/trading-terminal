// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who answers this conversation: the provider, its model and the effort.
 *
 * Every AI call goes through `resolveAiChoice`, and so does the chip that
 * says who is answering, so what is on screen and what is sent cannot differ.
 *
 * The order: what this conversation was given, then what was picked last, then
 * what the provider is set up with. An AI that is not connected any more is
 * skipped over, not an error: the thread goes on with whoever is there.
 */
import { effortFor } from '@pairlens/shared/ai-models'

import {
  connectedAiProviders,
  resolveAiProvider,
  setPreferredAiProvider,
} from './preferred-provider'
import type { AiEffort, AiModel } from '@pairlens/shared/ai-models'
import type { PluginInstance, PluginManifest } from '@pairlens/plugin-system'
import type { AiProviderSource } from './preferred-provider'
import { getLedgerEntry } from '@/lib/plugins/plugin-ledger'
import { modelKey, useAiChoiceStore } from '@/stores/ai-choice-store'

export type AiChoice = {
  provider: PluginInstance
  /** `id` is '' when the provider picks for itself and has not said which. */
  model: AiModel
  /** Null: the model has no setting, or nothing is known about it yet. */
  effort: AiEffort | null
  /**
   * Only the id is known: the provider has not listed its models yet, so
   * there is no name for it and no saying which efforts it takes.
   */
  unlisted?: boolean
}

/** The model in the provider's own settings, or its default. */
export function configuredModel(manifest: PluginManifest): string {
  const saved = getLedgerEntry(manifest.id)?.config?.['model']
  const own = typeof saved === 'string' ? saved.trim() : ''
  if (own) return own
  const fallback = manifest.config?.['model']?.default
  return typeof fallback === 'string' ? fallback.trim() : ''
}

function rememberedModel(manifest: PluginManifest): string {
  const { models, first } = useAiChoiceStore.getState()
  const configured = configuredModel(manifest)
  const pick = models[manifest.id] as { id: string; over: string } | undefined
  if (pick && pick.over === configured) return pick.id
  return configured || (first[manifest.id] ?? '')
}

/** What a provider would answer with if it were given this conversation. */
export function aiChoiceOf(provider: PluginInstance): AiChoice {
  return describe(provider, rememberedModel(provider.manifest))
}

function describe(
  provider: PluginInstance,
  id: string,
  effort?: AiEffort,
): AiChoice {
  const { known, efforts } = useAiChoiceStore.getState()
  const key = modelKey(provider.manifest.id, id)
  const model = known[key] as AiModel | undefined
  if (!model)
    return {
      provider,
      model: { id, name: id },
      effort: null,
      unlisted: true,
    }
  return { provider, model, effort: effortFor(model, effort ?? efforts[key]) }
}

export function resolveAiChoice(
  manager: AiProviderSource,
  conversation?: string | null,
): AiChoice | null {
  const own = conversation
    ? useAiChoiceStore.getState().conversations[conversation]
    : undefined
  if (own) {
    const provider = connectedAiProviders(manager).find(
      (plugin) => plugin.manifest.id === own.provider,
    )
    if (provider) {
      const model = own.model || rememberedModel(provider.manifest)
      return describe(provider, model, own.effort)
    }
  }
  const provider = resolveAiProvider(manager)
  return provider ? aiChoiceOf(provider) : null
}

/**
 * Write down who a conversation is with, so that a pick made in another one
 * does not move it. Called when a question leaves.
 */
export function settleAiChoice(conversation: string, choice: AiChoice): void {
  useAiChoiceStore.getState().assign(conversation, {
    provider: choice.provider.manifest.id,
    model: choice.model.id,
    ...(choice.effort ? { effort: choice.effort } : {}),
  })
}

/** Somebody picked this: for the conversation they are in, and for new ones. */
export function pickAiChoice(
  choice: AiChoice,
  conversation: string | null,
): void {
  const { manifest } = choice.provider
  setPreferredAiProvider(manifest.id)
  if (!choice.model.id) {
    // It has not said which models it has, so there is only the provider.
    if (conversation) settleAiChoice(conversation, choice)
    return
  }
  useAiChoiceStore.getState().pick(
    {
      provider: manifest.id,
      model: choice.model,
      effort: choice.effort,
      unlisted: choice.unlisted,
      configured: configuredModel(manifest),
    },
    conversation,
  )
}

/**
 * A provider that was just connected answers from now on, the conversation on
 * screen included: whoever connects an AI means to use it for what they are
 * looking at.
 */
export function answerWith(
  providerId: string,
  manager: AiProviderSource,
  conversation: string | null,
): void {
  const provider = connectedAiProviders(manager).find(
    (plugin) => plugin.manifest.id === providerId,
  )
  if (provider) pickAiChoice(aiChoiceOf(provider), conversation)
  else setPreferredAiProvider(providerId)
}
