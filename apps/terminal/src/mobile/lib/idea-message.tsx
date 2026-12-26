// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Renders nothing. A price that one of the user's ideas was waiting for, said
 * from the top of the screen: on the phone there is no bubble to say it.
 */
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { useMobileActions, useMobileNav } from '../mobile-focus-context'
import { ideaNews } from '@/lib/assistant-memory/idea-words'
import { newsIn } from '@/lib/assistant-memory/memory'
import { MESSAGE_ALERT_MS, hush, say } from '@/lib/messages'
import {
  storedMemory,
  useAssistantMemoryStore,
} from '@/stores/assistant-memory-store'

const MESSAGE = 'assistant-idea'

/** The assistant's mark in ink, for a tile that is iris already. */
function Bubble() {
  return <span className="size-5 rounded-full rounded-bl-[3px] bg-current" />
}

export function IdeaMessage() {
  const { t } = useTranslation()
  const { selectTab } = useMobileActions()
  const there = useMobileNav().activeTab === 'copilot'
  const id = useAssistantMemoryStore(({ memory }) => newsIn(memory)?.id)

  useEffect(() => {
    const news = newsIn(storedMemory())
    // The assistant's own page opens on it.
    if (!news || there) return
    const { title, more } = ideaNews(t, news)
    say(
      {
        look: 'bell',
        icon: Bubble,
        color: 'var(--field-iris)',
        title,
        detail: more,
        ms: MESSAGE_ALERT_MS,
        actions: [
          {
            label: t('messages.alert.open'),
            onPress: () => selectTab('copilot'),
          },
        ],
      },
      MESSAGE,
    )
    return () => hush(MESSAGE)
  }, [id, there, selectTab, t])

  return null
}
