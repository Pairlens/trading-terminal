// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a new conversation says about the user's memory: how much of it there
 * is, with a way to leave it out this once, and the price of an idea that was
 * reached while nobody was looking.
 */
import { ArrowUpRight, UserRound } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { IdeaRuler } from './idea-ruler'
import { GoneRow } from './memory-row'
import type { ReactNode } from 'react'
import type { IdeaMemory } from '@/lib/assistant-memory/memory'
import { useTraderNotes } from '@/hooks/use-trader-notes'
import { track } from '@/lib/analytics-events'
import { forgetForNow, useForgotten } from '@/lib/assistant-memory/forgotten'
import { ideaNews } from '@/lib/assistant-memory/idea-words'
import { newsIn, seen, setWithout } from '@/lib/assistant-memory/memory'
import { plainNumber } from '@/lib/workflows/step-text'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'
import {
  storedMemory,
  useAssistantMemoryStore,
} from '@/stores/assistant-memory-store'
import { useAssistantStore } from '@/stores/assistant-store'

export function MemoryLine({ conversationId }: { conversationId: string }) {
  const { t } = useTranslation()
  const [notes] = useTraderNotes()
  const memory = useAssistantMemoryStore((state) => state.memory)
  const change = useAssistantMemoryStore((state) => state.change)
  const forgotten = useForgotten((state) => state.last?.items.length ?? 0)
  const known =
    (memory.on ? memory.items.length : 0) +
    [notes.trade, notes.answer].filter((note) => note.trim() !== '').length

  // An idea closed on this very page, for as long as it can come back.
  if (forgotten > 0) return <GoneRow count={forgotten} />

  const without = memory.without.includes(conversationId)
  const leaveOut = (leave: boolean) => {
    change((all) => setWithout(all, conversationId, leave))
    if (leave) track('assistant_memory_left_out')
  }
  return (
    <div className="memory-line" data-rise>
      {without ? (
        <span>
          <UserRound aria-hidden className="size-4 shrink-0" />
          {t('assistantMemory.blank.without')}
        </span>
      ) : (
        <button
          onClick={() => useAssistantStore.getState().showMemory('blank')}
          type="button"
        >
          <UserRound aria-hidden className="size-4 shrink-0" />
          {known > 0
            ? t('assistantDock.notes.edit')
            : t('assistantDock.notes.add')}
          {known > 0 ? <b>{known}</b> : null}
        </button>
      )}
      {known > 0 ? (
        <button
          className="memory-small"
          onClick={() => leaveOut(!without)}
          type="button"
        >
          {without
            ? t('assistantMemory.blank.bringBack')
            : t('assistantMemory.blank.leaveOut')}
        </button>
      ) : null}
    </div>
  )
}

/** The user has seen what the price did, whatever they do about it. */
export function sawIdeaNews(): void {
  const news = newsIn(storedMemory())
  if (!news) return
  useAssistantMemoryStore
    .getState()
    .change((memory) => seen(memory, [news.id], Date.now()))
}

const isBlank = () => {
  const { activeId, threads } = useAssistantConversationsStore.getState()
  return !activeId || (threads[activeId]?.length ?? 0) === 0
}

/**
 * With a price that was reached, the assistant opens on that and not on the
 * conversation of yesterday. Closing it again is having seen it.
 */
export function useOpensOnNews(visible: boolean): void {
  const was = useRef(false)
  // Before the question of whoever opened it is taken up: that goes first.
  useLayoutEffect(() => {
    if (visible === was.current) return
    was.current = visible
    if (!newsIn(storedMemory())) return
    if (!visible) {
      if (isBlank()) sawIdeaNews()
      return
    }
    const { seed, runPhase } = useAssistantStore.getState()
    if (seed || runPhase !== 'idle' || isBlank()) return
    useAssistantConversationsStore.getState().create()
  }, [visible])
}

export function IdeaNews({
  item,
  visible,
  onAsk,
  heading,
}: {
  item: IdeaMemory
  visible: boolean
  onAsk: (text: string) => void
  /** The title, the way this shell draws the one of an empty conversation. */
  heading: (title: string) => ReactNode
}) {
  const { t } = useTranslation()
  const { id, idea, state } = item
  const { title, more } = ideaNews(t, item)
  const to = state === 'wrong' ? 'wrong' : 'on'

  useEffect(() => {
    if (visible) track('assistant_idea_news', { to, answer: 'shown' })
  }, [visible, id, to])

  const ask = (words: string) => {
    track('assistant_idea_news', { to, answer: 'asked' })
    onAsk(`${title} ${words}`)
  }
  const plan = { price: plainNumber(idea.wrongAt) }
  const questions =
    to === 'wrong'
      ? [t('assistantMemory.news.wrongOrEarly')]
      : [
          idea.side === 'long'
            ? t('assistantMemory.news.planLong', plan)
            : t('assistantMemory.news.planShort', plan),
          t('assistantMemory.news.whatChanged'),
        ]
  return (
    <>
      <div className="memory-news">
        {heading(title)}
        <p>{more}</p>
        <IdeaRuler idea={idea} live={visible} />
      </div>
      <div className="assistant-asks flex flex-col">
        {questions.map((words) => (
          <Way key={words} onClick={() => ask(words)} text={words} />
        ))}
        <Way
          onClick={() => {
            track('assistant_idea_news', { to, answer: 'closed' })
            forgetForNow([id])
          }}
          text={t('assistantMemory.news.close')}
        />
        {to === 'wrong' ? (
          <Way
            onClick={() => {
              track('assistant_idea_news', { to, answer: 'moved' })
              useAssistantStore.getState().showMemory('news', id)
            }}
            text={t('assistantMemory.news.move')}
          />
        ) : null}
      </div>
    </>
  )
}

function Way({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button className="assistant-ask" data-rise onClick={onClick} type="button">
      <span className="min-w-0">{text}</span>
      <ArrowUpRight className="size-4 shrink-0" />
    </button>
  )
}
