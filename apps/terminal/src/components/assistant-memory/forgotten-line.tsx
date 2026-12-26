// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the assistant forgot because you asked it to, in the conversation. It
 * stays there, so unlike in the list there is no hurry to take it back.
 */
import { useTranslation } from 'react-i18next'

import type { Memory } from '@/lib/assistant-memory/memory'
import { ideaSentence } from '@/lib/assistant-memory/idea-words'
import { restore } from '@/lib/assistant-memory/memory'
import { useAssistantMemoryStore } from '@/stores/assistant-memory-store'

export function ForgottenLine({ items }: { items: ReadonlyArray<Memory> }) {
  const { t } = useTranslation()
  const kept = useAssistantMemoryStore((state) => state.memory.items)
  const change = useAssistantMemoryStore((state) => state.change)
  const gone = items.filter(({ id }) => kept.every((item) => item.id !== id))
  if (gone.length === 0) return null
  const [first] = gone
  return (
    <div className="memory-gone" role="status">
      <span>
        {gone.length > 1 || !first
          ? t('assistantMemory.list.forgottenAll', { total: gone.length })
          : t('assistantMemory.list.forgotten')}
        {gone.length === 1 && first ? (
          <small dir="auto">
            {first.kind === 'idea' ? ideaSentence(t, first.idea) : first.text}
          </small>
        ) : null}
      </span>
      <button
        className="memory-undo"
        onClick={() => change((memory) => restore(memory, gone, Date.now()))}
        type="button"
      >
        <em>{t('assistantDock.conversations.undo')}</em>
      </button>
    </div>
  )
}
