// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Deleting a conversation, with six seconds to change your mind.
 *
 * Nothing leaves the device's storage until the time is up, so Undo is not a
 * restore: the thread never went anywhere. Closing the app inside those six
 * seconds keeps the conversation, which is the safe way round.
 */
import { create } from 'zustand'

import { track } from '@/lib/analytics-events'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'

export const UNDO_MS = 6000

type TrashStore = {
  /** Conversations on their way out, by id. */
  going: Record<string, true>
}

export const useConversationTrash = create<TrashStore>(() => ({ going: {} }))

const timers = new Map<string, ReturnType<typeof setTimeout>>()

function forget(id: string) {
  timers.delete(id)
  useConversationTrash.setState((state) => {
    const going = { ...state.going }
    delete going[id]
    return { going }
  })
}

export function trashConversation(
  id: string,
  surface: 'dock' | 'mobile',
): void {
  if (timers.has(id)) return
  useConversationTrash.setState((state) => ({
    going: { ...state.going, [id]: true },
  }))
  // The one on screen has to be somebody else before it goes, or the window
  // would go on answering into a thread that is about to be deleted.
  const store = useAssistantConversationsStore.getState()
  if (store.activeId === id) {
    const { going } = useConversationTrash.getState()
    const next = store.conversations.find((meta) => !(meta.id in going))
    if (next) store.select(next.id)
    else store.create()
  }
  timers.set(
    id,
    setTimeout(() => {
      const { remove } = useAssistantConversationsStore.getState()
      remove(id)
      forget(id)
      track('assistant_conversation_action', {
        action: 'deleted',
        count: useAssistantConversationsStore.getState().conversations.length,
        surface,
      })
    }, UNDO_MS),
  )
}

export function restoreConversation(id: string): void {
  const timer = timers.get(id)
  if (!timer) return
  clearTimeout(timer)
  forget(id)
}
