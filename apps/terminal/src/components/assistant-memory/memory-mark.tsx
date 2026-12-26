// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The small bubble behind a sentence of an answer that leaned on something the
 * user said. It opens what that was, with where they said it and the way to
 * change or forget it. One that has been forgotten since leaves no mark.
 */
import { ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { GoneRow } from './memory-row'
import type { MemorySource } from '@/lib/assistant-memory/memory'
import { forgetForNow, useForgotten } from '@/lib/assistant-memory/forgotten'
import { dayText } from '@/lib/format-time'
import { ideaSentence } from '@/lib/assistant-memory/idea-words'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'
import { useAssistantMemoryStore } from '@/stores/assistant-memory-store'
import { useAssistantStore } from '@/stores/assistant-store'

export function MemoryMark({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const item = useAssistantMemoryStore(({ memory }) =>
    memory.items.find((one) => one.id === id),
  )
  const goneHere = useForgotten(
    ({ last }) => open && last?.items.some((one) => one.id === id) === true,
  )

  if (goneHere) return <GoneRow />
  if (!item) return null
  const text = item.kind === 'idea' ? ideaSentence(t, item.idea) : item.text
  return (
    <>
      <button
        aria-expanded={open}
        aria-label={`${t('assistantMemory.mark')}: ${text}`}
        className="memory-mark"
        onClick={() => setOpen(!open)}
        title={t('assistantMemory.mark')}
        type="button"
      >
        <span aria-hidden className="memory-dot" />
      </button>
      {open ? (
        <span className="memory-said" ref={bringIntoView}>
          <b dir="auto">{text}</b>
          {item.source ? (
            <SaidIn
              day={dayText(item.createdAt, i18n.language)}
              source={item.source}
            />
          ) : (
            <span className="memory-from">
              {t('assistantMemory.list.addedByHand')}
            </span>
          )}
          <span className="memory-said-do">
            <button
              className="memory-small"
              onClick={() =>
                useAssistantStore.getState().showMemory('mark', id)
              }
              type="button"
            >
              {t('assistantMemory.list.change')}
            </button>
            <button
              className="memory-small"
              onClick={() => forgetForNow([id])}
              type="button"
            >
              {t('assistantMemory.list.forget')}
            </button>
          </span>
        </span>
      ) : null}
    </>
  )
}

/** Under the last line of the answer it would open behind the message box. */
function bringIntoView(node: HTMLElement | null) {
  node?.scrollIntoView({ block: 'nearest' })
}

/** Where they said it, and the way back there while it still exists. */
function SaidIn({
  source: { conversationId },
  day,
}: {
  source: MemorySource
  day: string
}) {
  const { t } = useTranslation()
  const leadsBack = useAssistantConversationsStore(
    ({ activeId, conversations }) =>
      activeId !== conversationId &&
      conversations.some(({ id }) => id === conversationId),
  )
  const words = t('assistantMemory.list.saidOn', { day })
  if (!leadsBack) return <span className="memory-from">{words}</span>
  return (
    <button
      className="memory-from"
      onClick={() =>
        useAssistantConversationsStore.getState().select(conversationId)
      }
      type="button"
    >
      {words}
      <ArrowUpRight aria-hidden className="size-[13px]" />
    </button>
  )
}
