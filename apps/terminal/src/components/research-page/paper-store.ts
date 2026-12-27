// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The report that is laid out for a printer right now, and how it is seen. */
import { createContext, useContext } from 'react'
import { create } from 'zustand'

type PaperState = {
  /** The report, by its id, and the name its file should have. */
  sheet: { id: string; name: string } | null
  lay: (id: string, name: string) => void
  clear: () => void
}

export const usePaperStore = create<PaperState>((set) => ({
  sheet: null,
  lay: (id, name) => set({ sheet: { id, name } }),
  clear: () => set({ sheet: null }),
}))

/**
 * On paper nothing opens, so a claim has the number of its page in the list at
 * the end. Null on a screen.
 */
export const PaperContext = createContext<
  ((url: string) => number | undefined) | null
>(null)

export const usePaperNumbers = () => useContext(PaperContext)
