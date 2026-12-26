// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test'

import {
  UNDO_MS,
  restoreConversation,
  trashConversation,
  useConversationTrash,
} from '../conversation-trash'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'

const chats = () => useAssistantConversationsStore.getState()
/** A conversation with something in it. An empty one is dropped anyway. */
const started = () => {
  const id = chats().create()
  chats().setMessages(id, [
    { id: 'm', role: 'user', parts: [{ type: 'text', text: 'Hello' }] },
  ])
  return id
}
const has = (id: string) => chats().conversations.some((m) => m.id === id)

beforeEach(() => jest.useFakeTimers())
afterEach(() => {
  jest.advanceTimersByTime(UNDO_MS)
  jest.useRealTimers()
})

describe('deleting a conversation', () => {
  test('keeps it until the time to undo has passed', () => {
    const id = started()
    trashConversation(id, 'dock')
    expect(useConversationTrash.getState().going[id]).toBe(true)
    // Another one is on screen by now, so no answer lands in this one.
    expect(chats().activeId).not.toBe(id)
    expect(has(id)).toBe(true)

    jest.advanceTimersByTime(UNDO_MS)
    expect(has(id)).toBe(false)
    expect(id in useConversationTrash.getState().going).toBe(false)
  })

  test('undo leaves it as it was', () => {
    const id = started()
    trashConversation(id, 'dock')
    restoreConversation(id)
    jest.advanceTimersByTime(UNDO_MS)
    expect(has(id)).toBe(true)
  })
})
