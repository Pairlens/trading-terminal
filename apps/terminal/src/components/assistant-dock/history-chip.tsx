// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "History 12": the way back to earlier conversations, and the only place
 * that says something happened in one of them. A cream dot is a question
 * waiting for you, a small bubble is an answer you have not read.
 */
import { useTranslation } from 'react-i18next'
import { History } from 'lucide-react'

import { useConversationTrash } from '@/lib/assistant-core/conversation-trash'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'
import { useAssistantStore } from '@/stores/assistant-store'

export function useConversationNews(): 'waiting' | 'answered' | null {
  return useAssistantStore((state) => {
    const news = Object.values(state.news)
    if (news.includes('waiting')) return 'waiting'
    return news.length > 0 ? 'answered' : null
  })
}

export function useConversationCount(): number {
  const going = useConversationTrash((state) => state.going)
  return useAssistantConversationsStore(
    (state) =>
      state.conversations.filter(
        (meta) => meta.messageCount > 0 && !(meta.id in going),
      ).length,
  )
}

export function HistoryChip({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation()
  const count = useConversationCount()
  const news = useConversationNews()
  if (count === 0) return null
  return (
    <button
      type="button"
      className="assistant-chip"
      data-news={news ?? undefined}
      onClick={onOpen}
      aria-label={
        news === 'waiting'
          ? t('assistantDock.conversations.openWaiting')
          : news === 'answered'
            ? t('assistantDock.conversations.openAnswered')
            : t('assistantDock.conversations.open')
      }
    >
      <History className="size-[15px] shrink-0" />
      <span>{t('assistantDock.conversations.history')}</span>
      <b>{count}</b>
    </button>
  )
}
