// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What was drawn on a chart, kept per market and pair. */
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'

import { emitWrite } from '@/lib/sync/sync-channel'
import { printOf } from '@/lib/value-print'

export const DRAWINGS_KEY = 'terminal.drawings'
const DRAWINGS_STORAGE_KEY = `pairlens:${DRAWINGS_KEY}`

/** What a chart shows when another window or device drew on it meanwhile. */
export function withUnsavedDrawings(
  saved: Array<DrawingObject>,
  unsaved: Array<DrawingObject> | undefined,
): Array<DrawingObject> {
  if (!unsaved) return saved
  const ids = new Set(unsaved.map((drawing) => drawing.id))
  return [...saved.filter((drawing) => !ids.has(drawing.id)), ...unsaved]
}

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
    // Every chart saves once when it opens, and what it saves is what it read.
    if (printOf(map[key] ?? []) === printOf(drawings)) return
    if (drawings.length > 0) {
      map[key] = drawings
    } else {
      delete map[key]
    }
    localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(map))
    emitWrite(DRAWINGS_KEY, map)
  } catch {
    // Ignore storage errors
  }
}
