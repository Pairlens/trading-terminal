// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The line beside the bubble ──────────────────────────────────────────
//
// One hook for both placements, because the rule is the same in each:
// while a run is going the bubble reports what it is doing, and the rest
// of the time it offers the most relevant thing to ask for here. A price
// that one of the user's ideas was waiting for comes before that. Only
// where the line is drawn differs, and that is the caller's business.

import { useTranslation } from 'react-i18next'

import { useAssistantSurfaces } from './surface-registry'
import { ideaNews } from '@/lib/assistant-memory/idea-words'
import { newsIn } from '@/lib/assistant-memory/memory'
import { useAssistantMemoryStore } from '@/stores/assistant-memory-store'
import { useAssistantStore } from '@/stores/assistant-store'

export type AssistantBubbleLabel = {
  label: string
  busy: boolean
  /** Something happened, so it is said without being asked. */
  news: boolean
}

export function useAssistantBubbleLabel(): AssistantBubbleLabel {
  const { t } = useTranslation()
  // Re-renders when a surface mounts, unmounts or bumps its revision,
  // which is exactly when the suggestion can change.
  const registry = useAssistantSurfaces()
  const phase = useAssistantStore((state) => state.runPhase)

  const idea = useAssistantMemoryStore(({ memory }) => newsIn(memory))

  if (phase !== 'idle') {
    return {
      busy: true,
      news: false,
      label:
        phase === 'search'
          ? t('assistantDock.statusSearching')
          : phase === 'tool'
            ? t('assistantDock.statusUsingTools')
            : t('assistantDock.statusThinking'),
    }
  }

  if (idea) return { busy: false, news: true, label: ideaNews(t, idea).line }

  const suggestion = registry.getSuggestion()
  return {
    busy: false,
    news: false,
    label: suggestion
      ? t(suggestion.key, suggestion.values)
      : t('assistantDock.defaultSuggestion'),
  }
}
