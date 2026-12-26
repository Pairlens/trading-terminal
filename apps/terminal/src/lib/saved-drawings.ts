// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What was drawn on a chart, kept per market and pair. */
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'

import { emitWrite } from '@/lib/sync/sync-channel'

const DRAWINGS_STORAGE_KEY = 'pairlens:terminal.drawings'

export function loadDrawingsForKey(key: string): Array<DrawingObject> {
  try {
    const stored = localStorage.getItem(DRAWINGS_STORAGE_KEY)
    if (stored) {
      const map = JSON.parse(stored) as Record<string, Array<DrawingObject>>
      return map[key] ?? []
    }
  } catch {
    // Ignore parse errors
  }
  return []
}

export function saveDrawingsForKey(
  key: string,
  drawings: Array<DrawingObject>,
): void {
  try {
    const stored = localStorage.getItem(DRAWINGS_STORAGE_KEY)
    const map: Record<string, Array<DrawingObject>> = stored
      ? JSON.parse(stored)
      : {}
    if (drawings.length > 0) {
      map[key] = drawings
    } else {
      delete map[key]
    }
    localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(map))
    emitWrite('terminal.drawings', map)
  } catch {
    // Ignore storage errors
  }
}
