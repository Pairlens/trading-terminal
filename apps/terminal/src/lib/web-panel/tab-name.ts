// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { faceOf } from './face'
import { webPages } from './pages'
import type { PaneInstance } from '@/lib/layout/types'
import { useWebMemory } from '@/stores/web-memory-store'

/** What a web panel is called right now, for a sentence about it. */
export function webTabName(pane: PaneInstance): string | null {
  if (pane.type !== 'web') return null
  const page = webPages.get(pane.id)
  const last = useWebMemory.getState().last[pane.id]
  return (
    faceOf(pane.overrides, page?.title && !page.fake ? page : last)?.name ??
    null
  )
}
