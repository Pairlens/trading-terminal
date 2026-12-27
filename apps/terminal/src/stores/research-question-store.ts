// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The question being put together on the Research page, before it is asked.
 *
 * It lives outside the page so that a look at a chart, or a panel closed on
 * the phone, does not lose it. It is never saved: a half question from last
 * week is nobody's.
 */
import { create } from 'zustand'

import type { AskAbout, ResearchAsk } from '@/lib/research/ask'
import { isWholeQuestion, questionsFor } from '@/lib/research/ask'

type ResearchQuestionStore = {
  ask: ResearchAsk | null
  /** They pressed "New research": the empty field is waiting for them. */
  fresh: boolean
  /** Start with something to ask about, and maybe the question already typed. */
  begin: (about: AskAbout, words?: string) => void
  change: (step: Partial<ResearchAsk>) => void
  /** All of it at once: "Go on from here", or a kind of question picked first. */
  put: (ask: ResearchAsk) => void
  clear: () => void
  startNew: () => void
  /** The field has been given to them. */
  settled: () => void
}

export const useResearchQuestionStore = create<ResearchQuestionStore>(
  (set, get) => ({
    ask: null,
    fresh: false,
    begin: (about, words) => {
      const where = get().ask?.where ?? 'everywhere'
      const typed = words?.trim()
      set({
        ask: typed
          ? { about, question: 'own', words: typed, where }
          : {
              about,
              question:
                about.kind === 'topic' && isWholeQuestion(about.words)
                  ? 'own'
                  : questionsFor(about)[0],
              where,
            },
      })
    },
    change: (step) =>
      set(({ ask }) => (ask ? { ask: { ...ask, ...step } } : {})),
    put: (ask) => set({ ask }),
    clear: () => set({ ask: null }),
    startNew: () => set({ ask: null, fresh: true }),
    settled: () => set({ fresh: false }),
  }),
)
