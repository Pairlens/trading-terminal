// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Forgetting something by hand, with a few seconds to change your mind.
 *
 * It is gone from the memory at once, so the next question goes without it.
 * What is kept here is only what Undo needs: the lines, and the order the
 * list was in.
 */
import { create } from 'zustand'
import { forget, restore } from './memory'
import type { Memory } from './memory'
import { track } from '@/lib/analytics-events'
import { UNDO_MS } from '@/lib/assistant-core/conversation-trash'
import {
  storedMemory,
  useAssistantMemoryStore,
} from '@/stores/assistant-memory-store'

type Forgotten = {
  items: Array<Memory>
  /** Every line of the list as it was, for where these stood. */
  order: Array<string>
}

export const useForgotten = create<{ last: Forgotten | null }>(() => ({
  last: null,
}))

let timer: ReturnType<typeof setTimeout> | undefined

export function forgetForNow(ids: ReadonlyArray<string>): void {
  const before = storedMemory().items
  const items = before.filter(({ id }) => ids.includes(id))
  if (items.length === 0) return
  const now = Date.now()
  useAssistantMemoryStore
    .getState()
    .change((memory) => forget(memory, ids, now))
  track('assistant_memory_forgotten', { count: items.length, via: 'list' })
  // One at a time: the row before it has had its chance.
  clearTimeout(timer)
  useForgotten.setState({
    last: { items, order: before.map(({ id }) => id) },
  })
  timer = setTimeout(() => useForgotten.setState({ last: null }), UNDO_MS)
}

export function bringBack(): void {
  const { last } = useForgotten.getState()
  if (!last) return
  clearTimeout(timer)
  useForgotten.setState({ last: null })
  useAssistantMemoryStore
    .getState()
    .change((memory) => restore(memory, last.items, Date.now(), last.order))
}
