// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Saying the same thing twice in the same words ────────────────────
//
// Every step sends the whole conversation again, and a provider only reads
// it cheaply (a tenth to a twentieth of the price, and much sooner) up to
// the first byte that differs from last time. So what a turn told the model
// about the screen has to be told again exactly as it was, not as the
// screen is now. This remembers it, per conversation.
//
// In memory only. After a reload the provider's copy is gone too (it lasts
// about five minutes), and what was on somebody's screen last week is not
// worth keeping, or syncing, with the thread.

import type { ToolSetId } from './tool-sets'
import type { UIMessage } from 'ai'

export type TurnRecord = {
  /** The block that went in front of the question. */
  state: string
  /** The guides it carried, so that no later turn repeats them. */
  guides: ReadonlyArray<string>
  /** The memory it told, or null when it left it at what was told before. */
  memory?: string | null
}

export class ConversationPrefix {
  /** Tool sets brought in so far. They only ever grow. */
  readonly sets = new Set<ToolSetId>()
  /** Guides `open_tools` handed over, as answers in the conversation. */
  handedOver = new Set<string>()
  private turns = new Map<string, TurnRecord>()

  turn(messageId: string): TurnRecord | undefined {
    return this.turns.get(messageId)
  }

  setTurn(messageId: string, record: TurnRecord): void {
    this.turns.set(messageId, record)
  }

  forget(messageId: string): void {
    this.turns.delete(messageId)
  }

  /** Whether the model can already read this guide further up. */
  knowsGuide(key: string): boolean {
    if (this.handedOver.has(key)) return true
    return [...this.turns.values()].some(({ guides }) => guides.includes(key))
  }

  /** What the model was last told that it remembers. */
  toldMemory(): string | null {
    const told = [...this.turns.values()].flatMap(({ memory }) => memory ?? [])
    return told.at(-1) ?? null
  }

  /** Drop what belongs to messages that were edited away or cleared. */
  keepOnly(messages: ReadonlyArray<Pick<UIMessage, 'id'>>): void {
    const ids = new Set(messages.map(({ id }) => id))
    for (const id of this.turns.keys()) if (!ids.has(id)) this.turns.delete(id)
  }

  /** The messages as the model is given them: each question with its state. */
  apply(messages: ReadonlyArray<UIMessage>): Array<UIMessage> {
    return messages.map((message) => {
      const record = this.turns.get(message.id)
      if (!record) return message
      return {
        ...message,
        parts: [{ type: 'text', text: record.state }, ...message.parts],
      }
    })
  }
}
