// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { ComponentType } from 'react'

import { lazyChunk, preloadChunk } from '@/lib/lazy-chunk'

/**
 * A page, or the shell around it, that only a computer draws.
 *
 * The router fetches the page of every address it opens, and a phone opens the
 * same addresses with a shell of its own (`src/mobile/`). So what the router
 * fetches is this, and the page behind it comes along at once where it will be
 * drawn. A window that grows past the phone's width asks for it then.
 */
export function desktopPage<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) {
  const page = lazyChunk(factory)
  if (
    typeof document !== 'undefined' &&
    document.documentElement.dataset.viewport !== 'mobile'
  ) {
    void preloadChunk(page)
  }
  return page
}
