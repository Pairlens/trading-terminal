// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How far a report that is being written has got, by the call that asked.
 *
 * A report takes minutes, and a tool call is silent until it is over. The line
 * in the chat reads this one in between. It lives as long as the call.
 */
import { create } from 'zustand'

import type { ResearchStep } from '@/lib/research/run-research'

type ResearchProgress = {
  steps: Readonly<Record<string, ResearchStep>>
  reach: (toolCallId: string, step: ResearchStep) => void
  done: (toolCallId: string) => void
}

export const useResearchProgress = create<ResearchProgress>((set) => ({
  steps: {},
  reach: (toolCallId, step) =>
    set(({ steps }) => ({ steps: { ...steps, [toolCallId]: step } })),
  done: (toolCallId) =>
    set(({ steps }) => {
      const { [toolCallId]: _, ...rest } = steps
      return { steps: rest }
    }),
}))
