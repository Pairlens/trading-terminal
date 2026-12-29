// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How a drawing tool is written down, and the ones somebody keeps at hand.
 *
 * A favorite is a key (`hline`, `path:star`) that `lib/drawings/tools` turns
 * back into a tool. It follows the account, like everything about charts.
 */
import { useCallback } from 'react'

import type { DrawingToolType } from '@pairlens/fast-financial-charts/types'
import { usePersistedState } from '@/hooks/use-persisted-state'

export const DRAWING_FAVORITES_KEY = 'terminal.drawingFavorites'

// Shared empty default: a fresh `[]` per render would be a new reference on
// every call, and these feed hook dependency arrays downstream.
const NO_KEYS: Array<string> = []

/** Stable identity for a tool — path presets are separate tools to a user. */
export function drawingToolKey(
  tool: DrawingToolType,
  meta?: Record<string, unknown> | null,
): string {
  const preset = meta?.preset
  return typeof preset === 'string' ? `${tool}:${preset}` : tool
}

/** Cloud-hydrated values arrive as `unknown` — never hand a non-array on. */
function asKeys(value: Array<string>): Array<string> {
  return Array.isArray(value) ? value : NO_KEYS
}

/** Pinned tools, in the order the user pinned them. */
export function useDrawingFavorites(): [Array<string>, (key: string) => void] {
  const [stored, setFavorites] = usePersistedState<Array<string>>(
    DRAWING_FAVORITES_KEY,
    NO_KEYS,
  )
  const favorites = asKeys(stored)

  const toggleFavorite = useCallback(
    (key: string) => {
      setFavorites((prev) => {
        const current = asKeys(prev)
        return current.includes(key)
          ? current.filter((k) => k !== key)
          : [...current, key]
      })
    },
    [setFavorites],
  )

  return [favorites, toggleFavorite]
}
