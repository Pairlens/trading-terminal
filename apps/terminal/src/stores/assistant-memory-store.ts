// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The assistant's memory on this device. Written here first, always; it goes
 * to the account only when the user turned the `assistant` sync domain on.
 *
 * Every change starts from what is in storage, not from what this window last
 * saw: the desktop app has several windows, and a rule kept in one must not be
 * lost to a candle that closed in another.
 */
import { create } from 'zustand'
import type { AssistantMemory } from '@/lib/assistant-memory/memory'
import {
  MEMORY_KEY,
  NO_MEMORY,
  readMemory,
} from '@/lib/assistant-memory/memory'
import { emitWrite, onHydrate } from '@/lib/sync/sync-channel'

const STORAGE_KEY = `pairlens:${MEMORY_KEY}`

function stored(): AssistantMemory {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? readMemory(JSON.parse(raw)) : NO_MEMORY
  } catch {
    return NO_MEMORY
  }
}

type AssistantMemoryStore = {
  memory: AssistantMemory
  /** Change it with one of the steps in lib/assistant-memory/memory.ts. */
  change: (step: (memory: AssistantMemory) => AssistantMemory) => void
}

/** No room, or no storage at all: it holds for as long as this window does. */
let onlyHere = false

export const useAssistantMemoryStore = create<AssistantMemoryStore>(
  (set, get) => ({
    memory: stored(),
    change: (step) => {
      const now = onlyHere ? get().memory : stored()
      const memory = step(now)
      if (memory === now) return
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(memory))
        onlyHere = false
      } catch {
        onlyHere = true
      }
      set({ memory })
      emitWrite(MEMORY_KEY, memory)
    },
  }),
)

// Another window or another device wrote it, and it is in storage already.
onHydrate((key, value) => {
  if (key === MEMORY_KEY)
    useAssistantMemoryStore.setState({ memory: readMemory(value) })
})

/** The memory as it is now, for a caller that is not on screen. */
export const storedMemory = (): AssistantMemory =>
  useAssistantMemoryStore.getState().memory
