// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the research screens need from the place they are in. The page on a
 * computer and the screen on a phone show the same parts, and differ in how a
 * chart is opened and in where a panel hangs.
 */
import { createContext, useContext } from 'react'
import type { MarketRef } from '@pairlens/shared/market-ref'

import type { AskInstrument } from '@/lib/research/ask'

export type ResearchShell = {
  phone: boolean
  /** What a sheet covers. Null on a computer, where panels hang from words. */
  sheet: HTMLElement | null
  openChart: (ref: MarketRef) => void
  /** A closer look at something a report names, where no pointer can rest. */
  lookAt?: (one: AskInstrument) => void
  /** Another report, or the start with nothing. */
  open: (id: string | null) => void
}

export const ResearchShellContext = createContext<ResearchShell | null>(null)

export function useResearchShell(): ResearchShell {
  const shell = useContext(ResearchShellContext)
  if (!shell) throw new Error('A research screen needs its shell around it.')
  return shell
}
