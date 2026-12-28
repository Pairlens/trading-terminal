// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  Suspense,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

import type { ShortcutDefinition } from '@/hooks/use-keyboard-shortcuts'
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts'
import { useSettled } from '@/hooks/use-settled'
import { lazyChunk, preloadChunk } from '@/lib/lazy-chunk'

/**
 * It searches everything, so it brings a bit of everything along. Not part of
 * the start for that reason: it is fetched once the terminal has settled.
 */
const OmniSearchPalette = lazyChunk(() =>
  import('./omni-search-palette').then((m) => ({
    default: m.OmniSearchPalette,
  })),
)

/** Not whether it is open: every top bar reads this, and would render for it. */
type OmniSearchContextValue = {
  open: () => void
  close: () => void
}

const OmniSearchContext = createContext<OmniSearchContextValue | null>(null)

export function OmniSearchProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [isOpen, setIsOpen] = useState(false)
  // Ahead of the first ⌘K, so that it opens at once. A phone has no key for it.
  const settled = useSettled()
  const [here, setHere] = useState(false)
  if (isOpen && !here) setHere(true)
  useEffect(() => {
    if (!settled || document.documentElement.dataset.viewport === 'mobile') {
      return
    }
    void preloadChunk(OmniSearchPalette).then(() => setHere(true))
  }, [settled])

  const value = useMemo<OmniSearchContextValue>(
    () => ({ open: () => setIsOpen(true), close: () => setIsOpen(false) }),
    [],
  )

  // The palette answers from anywhere, including while a field has focus —
  // it's the one shortcut that has to work mid-typing.
  const shortcuts = useMemo<Array<ShortcutDefinition>>(
    () => [
      {
        commandId: 'general.commandPalette',
        action: () => setIsOpen(true),
        allowInInput: true,
      },
    ],
    [],
  )
  useKeyboardShortcuts(shortcuts)

  return (
    <OmniSearchContext.Provider value={value}>
      {children}
      {here ? (
        <Suspense fallback={null}>
          <OmniSearchPalette open={isOpen} onOpenChange={setIsOpen} />
        </Suspense>
      ) : null}
    </OmniSearchContext.Provider>
  )
}

export function useOmniSearch() {
  const context = useContext(OmniSearchContext)
  if (!context) {
    throw new Error('useOmniSearch must be used within OmniSearchProvider')
  }
  return context
}
