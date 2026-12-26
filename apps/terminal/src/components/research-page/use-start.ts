// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Starting a report from a screen, and what happens with no AI connected. */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import type { ResearchAsk } from '@/lib/research/ask'
import type { ResearchEntry } from '@/stores/research-store'
import { track } from '@/lib/analytics-events'
import { goOnWith, lookAgain, startResearch } from '@/lib/research/desk'
import { useAiSetupStore } from '@/stores/ai-setup-store'
import { useResearchQuestionStore } from '@/stores/research-question-store'

export function connectAi(): void {
  track('ai_connect_prompt_shown', { surface: 'research', trigger: 'manual' })
  useAiSetupStore.getState().open({ target: 'home', surface: 'research' })
}

/** Tavily or Exa, for an AI that cannot look anything up by itself. */
export function addSearch(): void {
  useAiSetupStore.getState().open({ target: 'search', surface: 'research' })
}

/** A report without an AI waits, and the dialog that ends the wait opens. */
function connectIfWaiting({ status }: ResearchEntry): void {
  if (status === 'waiting') connectAi()
}

export function useStart(onOpen: (id: string) => void) {
  const { i18n } = useTranslation()
  const { language } = i18n

  const start = useCallback(
    (ask: ResearchAsk) => {
      const entry = startResearch(ask, { language })
      useResearchQuestionStore.getState().clear()
      onOpen(entry.id)
      connectIfWaiting(entry)
    },
    [language, onOpen],
  )
  const again = useCallback(
    (id: string) => {
      const entry = lookAgain(id, { language })
      if (!entry) return
      onOpen(entry.id)
      connectIfWaiting(entry)
    },
    [language, onOpen],
  )
  const goOn = useCallback((id: string) => {
    if (!goOnWith(id)) connectAi()
  }, [])
  return { start, again, goOn }
}
