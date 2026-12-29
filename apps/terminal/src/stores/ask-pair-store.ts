// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A chart that was just put next to another one, and what it is of is still to
 * be said. Its own list of pairs opens by itself, once.
 *
 * The board knows that a chart landed and only the chart has the list, so the
 * question waits here for the one that can ask it.
 */
import { create } from 'zustand'

type AskPairStore = {
  paneId: string | null
  ask: (paneId: string) => void
  asked: () => void
}

export const useAskPairStore = create<AskPairStore>((set) => ({
  paneId: null,
  ask: (paneId) => set({ paneId }),
  asked: () => set({ paneId: null }),
}))
