// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which model answers, and how hard it thinks.
 *
 * Three memories, because the choice means three things:
 *
 *   - A CONVERSATION keeps the AI it was given. Going back to yesterday's
 *     thread should not hand it to whoever was picked for something else.
 *   - Each PROVIDER remembers its model, so switching to OpenAI and back does
 *     not lose the Claude model somebody chose.
 *   - Each MODEL remembers its effort, for the same reason.
 *
 * All of it stays on this device, like the keys it depends on: a model id is
 * useless on a laptop where that provider is not connected.
 *
 * The provider itself is `pairlens:ai.provider` (`lib/ai/preferred-provider`),
 * and turning all of this into one answer is `lib/ai/ai-choice`.
 */
import { create } from 'zustand'
import { isAiEffort } from '@pairlens/shared/ai-models'

import type { AiEffort, AiModel } from '@pairlens/shared/ai-models'

const STORAGE_KEY = 'pairlens:ai.choices'
/** More than the threads that are kept, so deleted ones just fall off. */
const MAX_CONVERSATIONS = 80
/** How many recent models a long list keeps at the top. */
const MAX_LATELY = 4

export type ConversationAi = {
  provider: string
  model: string
  effort?: AiEffort
}

type Saved = {
  /**
   * The model last picked per provider. `over` is the model the provider was
   * configured with at the time: change it in the provider's settings and the
   * settings win, because that was the later decision.
   */
  models: Record<string, { id: string; over: string }>
  /** Keyed `provider/model`. */
  efforts: Record<string, AiEffort>
  conversations: Record<string, ConversationAi>
  /** Model ids used per provider, newest first. */
  lately: Record<string, Array<string>>
  /**
   * What is known about the models above, keyed `provider/model`. Kept so the
   * chip has a name and the first question an effort before any list loads.
   */
  known: Record<string, AiModel>
  /** The first model a provider listed, for one configured without any. */
  first: Record<string, string>
}

const EMPTY: Saved = {
  models: {},
  efforts: {},
  conversations: {},
  lately: {},
  known: {},
  first: {},
}

export function modelKey(provider: string, model: string): string {
  return `${provider}/${model}`
}

function record<T>(
  value: unknown,
  keep: (entry: unknown) => T | null,
): Record<string, T> {
  if (typeof value !== 'object' || value === null) return {}
  const out: Record<string, T> = {}
  for (const [key, entry] of Object.entries(value)) {
    const kept = keep(entry)
    if (kept !== null) out[key] = kept
  }
  return out
}

const text = (value: unknown): string | null =>
  typeof value === 'string' ? value : null

/** What this device remembers, with anything unreadable left out. */
export function readAiChoices(): Saved {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    if (!raw) return EMPTY
    const saved = JSON.parse(raw) as Record<string, unknown>
    return {
      models: record(saved['models'], (entry) => {
        const { id, over } = (entry ?? {}) as Record<string, unknown>
        return typeof id === 'string' && typeof over === 'string'
          ? { id, over }
          : null
      }),
      efforts: record(saved['efforts'], (entry) =>
        isAiEffort(entry) ? entry : null,
      ),
      conversations: record(saved['conversations'], (entry) => {
        const { provider, model, effort } = (entry ?? {}) as Record<
          string,
          unknown
        >
        if (typeof provider !== 'string' || typeof model !== 'string')
          return null
        return isAiEffort(effort)
          ? { provider, model, effort }
          : { provider, model }
      }),
      lately: record(saved['lately'], (entry) =>
        Array.isArray(entry)
          ? entry.filter((id): id is string => typeof id === 'string')
          : null,
      ),
      known: record(saved['known'], (entry) => {
        const model = (entry ?? {}) as Partial<AiModel>
        if (!text(model.id) || !text(model.name)) return null
        const efforts = Array.isArray(model.efforts)
          ? model.efforts.filter(isAiEffort)
          : undefined
        return { ...(model as AiModel), efforts }
      }),
      first: record(saved['first'], text),
    }
  } catch {
    // Unreadable: everybody starts on their provider's own default.
    return EMPTY
  }
}

/** What somebody picked: always the whole answer, so nothing is guessed. */
export type AiPick = {
  provider: string
  model: AiModel
  effort: AiEffort | null
  /** Nothing but its id is known, which is not worth remembering. */
  unlisted?: boolean
  /** The model in the provider's settings right now. */
  configured: string
}

type AiChoiceStore = Saved & {
  /** A choice made on screen: for this conversation and for new ones. */
  pick: (pick: AiPick, conversation: string | null) => void
  /** Write down who a conversation is with, and nothing else. */
  assign: (conversation: string, ai: ConversationAi) => void
  /** A provider answered with its models. */
  learn: (
    provider: string,
    models: Array<AiModel>,
    /** The model in the provider's settings, worth knowing about too. */
    configured: string,
  ) => void
}

export const useAiChoiceStore = create<AiChoiceStore>((set, get) => {
  function save(next: Partial<Saved>): void {
    set(next)
    const { models, efforts, conversations, lately, known, first } = get()
    try {
      globalThis.localStorage?.setItem(
        STORAGE_KEY,
        JSON.stringify({
          models,
          efforts,
          conversations,
          lately,
          known,
          first,
        }),
      )
    } catch {
      // Storage refused: the choice holds for this session.
    }
  }

  function assigned(
    conversation: string,
    ai: ConversationAi,
  ): Saved['conversations'] {
    const { [conversation]: _was, ...rest } = get().conversations
    // Newest last, so what falls off the front is the oldest.
    return Object.fromEntries(
      [...Object.entries(rest), [conversation, ai] as const].slice(
        -MAX_CONVERSATIONS,
      ),
    )
  }

  return {
    ...readAiChoices(),

    pick: ({ provider, model, effort, unlisted, configured }, conversation) => {
      const { models, efforts, lately, known, conversations } = get()
      const key = modelKey(provider, model.id)
      save({
        models: { ...models, [provider]: { id: model.id, over: configured } },
        efforts: effort ? { ...efforts, [key]: effort } : efforts,
        lately: {
          ...lately,
          [provider]: [
            model.id,
            ...(lately[provider] ?? []).filter((id) => id !== model.id),
          ].slice(0, MAX_LATELY),
        },
        known: unlisted ? known : { ...known, [key]: model },
        conversations: conversation
          ? assigned(conversation, {
              provider,
              model: model.id,
              ...(effort ? { effort } : {}),
            })
          : conversations,
      })
    },

    assign: (conversation, ai) => {
      const was = get().conversations[conversation] as
        ConversationAi | undefined
      if (
        was?.provider === ai.provider &&
        was.model === ai.model &&
        was.effort === ai.effort
      )
        return
      save({ conversations: assigned(conversation, ai) })
    },

    learn: (provider, listed, configured) => {
      if (listed.length === 0) return
      const { known, models, conversations, lately, first } = get()
      const wanted = new Set([
        listed[0].id,
        configured,
        models[provider]?.id,
        ...(lately[provider] ?? []),
        ...Object.values(conversations)
          .filter((ai) => ai.provider === provider)
          .map((ai) => ai.model),
      ])
      const next = { ...known }
      let changed = first[provider] !== listed[0].id
      for (const model of listed) {
        const key = modelKey(provider, model.id)
        // One already kept is refreshed: a model can gain a level.
        if (!wanted.has(model.id) && !(key in known)) continue
        if (JSON.stringify(known[key]) === JSON.stringify(model)) continue
        next[key] = model
        changed = true
      }
      if (!changed) return
      save({ known: next, first: { ...first, [provider]: listed[0].id } })
    },
  }
})

/** Test seam. */
export function __resetAiChoicesForTests(): void {
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY)
  } catch {
    // No storage to clear.
  }
  useAiChoiceStore.setState(EMPTY)
}
