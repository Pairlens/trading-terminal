// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every answer carries who gave it, and the conversation says so in the one
 * place it matters: where somebody else takes over.
 *
 * It rides in the message's own metadata, so it is kept and synced with the
 * thread. Answers from before this existed have none and are passed over:
 * silence is right for them, a guess is not.
 */
import type { UIMessage } from 'ai'
import type { AiChoice } from './ai-choice'

export type AnsweredBy = {
  /** Plugin id, for the logo. */
  provider: string
  model: string
  /** What the model is called, as the chip said it at the time. */
  name: string
}

export function answererOf(choice: AiChoice): AnsweredBy {
  const { provider, model } = choice
  const name = choice.unlisted ? '' : (model.shortName ?? model.name)
  return {
    provider: provider.manifest.id,
    model: model.id,
    name: name || provider.manifest.name,
  }
}

/**
 * The provider's own safety check stopped the answer. It counts as a finished
 * run, often with no words in it, so without this nothing would be said.
 */
export function wasDeclined(message: UIMessage): boolean {
  return (
    (message.metadata as { declined?: unknown } | undefined)?.declined === true
  )
}

export function readAnswerer(message: UIMessage): AnsweredBy | null {
  const ai = (message.metadata as { ai?: Partial<AnsweredBy> } | undefined)?.ai
  if (typeof ai?.provider !== 'string' || typeof ai.name !== 'string')
    return null
  return {
    provider: ai.provider,
    model: typeof ai.model === 'string' ? ai.model : '',
    name: ai.name,
  }
}

/** The last one to answer in a thread, or null when nobody is known to. */
export function lastAnswerer(messages: Array<UIMessage>): AnsweredBy | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'assistant') continue
    const ai = readAnswerer(messages[i])
    if (ai) return ai
  }
  return null
}

/**
 * The questions that somebody new answers, by message id. A question with no
 * answer yet is on its way to `current`.
 */
export function takeovers(
  messages: Array<UIMessage>,
  current: AnsweredBy | null,
): Map<string, AnsweredBy> {
  const lines = new Map<string, AnsweredBy>()
  let before: AnsweredBy | null = null
  messages.forEach((message, index) => {
    if (message.role !== 'user') return
    const answer = messages[index + 1] as UIMessage | undefined
    const next =
      answer?.role === 'assistant'
        ? readAnswerer(answer)
        : answer
          ? null
          : current
    if (!next) return
    if (
      before &&
      (before.provider !== next.provider || before.model !== next.model)
    )
      lines.set(message.id, next)
    before = next
  })
  return lines
}
