// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The element that scrolls around a panel, for a list that draws only what
 *  is in view. */
import { createContext, useContext } from 'react'
import type { RefObject } from 'react'

export const PaneScrollContext =
  createContext<RefObject<HTMLDivElement | null> | null>(null)

export function usePaneScroll(): RefObject<HTMLDivElement | null> | null {
  return useContext(PaneScrollContext)
}
