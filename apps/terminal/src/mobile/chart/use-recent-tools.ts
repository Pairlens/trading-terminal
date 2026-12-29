// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The tools somebody took last on the phone. The first two stand in the row
 * under the chart, all four on top of the sheet with every tool.
 *
 * Only taking one from the sheet moves it to the front. Buttons that change
 * places under a thumb that is drawing are worse than an old order.
 */
import { useCallback, useMemo } from 'react'

import type { DrawingTool } from '@/lib/drawings/tools'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { findDrawingTool } from '@/lib/drawings/tools'

export const RECENT_TOOLS_KEY = 'mobile.drawingSlots'

/** What somebody has who never took any. */
export const FIRST_TOOLS: ReadonlyArray<string> = [
  'line',
  'hline',
  'fibonacci',
  'text',
]

/** How many of them fit in the row under the chart. */
export const IN_THE_ROW = 2

/** The list starts with the pointer, because older versions keep it there. */
const POINTER = 'select'

/** The last four, whatever an older or a newer version has written down. */
export function recentTools(stored: unknown): Array<string> {
  const keys = Array.isArray(stored) ? stored : []
  const known = keys.filter(
    (key): key is string =>
      typeof key === 'string' && findDrawingTool(key) !== undefined,
  )
  return [...new Set([...known, ...FIRST_TOOLS])].slice(0, FIRST_TOOLS.length)
}

/** The list once a tool was taken from the sheet. */
export function withTool(stored: unknown, key: string): Array<string> {
  const others = recentTools(stored).filter((one) => one !== key)
  return [POINTER, key, ...others].slice(0, FIRST_TOOLS.length + 1)
}

export function useRecentTools(): {
  tools: ReadonlyArray<DrawingTool>
  take: (key: string) => void
} {
  const [stored, setStored] = usePersistedState<Array<string>>(
    RECENT_TOOLS_KEY,
    [POINTER, ...FIRST_TOOLS],
  )
  const tools = useMemo(
    () => recentTools(stored).flatMap((key) => findDrawingTool(key) ?? []),
    [stored],
  )
  const take = useCallback(
    (key: string) => setStored((was) => withTool(was, key)),
    [setStored],
  )
  return { tools, take }
}
