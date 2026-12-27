// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { isSameArrangement } from './arrangement'
import { defaultLayoutOf, otherDefaultOf } from './default-layout'
import { isRetiredDefault, isSameBoard } from './retired-defaults'
import { isValidLayout } from './utils'
import type { TerminalLayout, WorkspaceConfig } from './types'
import { emitWrite } from '@/lib/sync/sync-channel'

const STORAGE_PREFIX = 'pairlens:'

/**
 * Load a workspace's layout from localStorage, falling back to its default. A
 * board nobody arranged follows the default: when a release changes it, and
 * when the same profile opens on a screen that has a default of its own.
 */
export function loadLayout(
  workspace: Pick<
    WorkspaceConfig,
    'storageKey' | 'defaultPreset' | 'widePreset'
  >,
): TerminalLayout {
  const { storageKey } = workspace
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw) {
      const parsed = JSON.parse(raw)
      const other = otherDefaultOf(workspace)
      if (
        isValidLayout(parsed) &&
        !isRetiredDefault(storageKey, parsed) &&
        !(other && isSameBoard(parsed, other))
      ) {
        return parsed
      }
    }
  } catch {
    // Ignore parse / storage errors
  }
  return structuredClone(defaultLayoutOf(workspace))
}

/**
 * Whether saving this arranges anything. A board is saved every time it is
 * drawn and every time a tab is opened, and neither is worth telling anyone.
 */
function isRearranged(layout: TerminalLayout, storageKey: string): boolean {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw === null) return false
    const saved: unknown = JSON.parse(raw)
    return !isValidLayout(saved) || !isSameArrangement(saved, layout)
  } catch {
    return true
  }
}

/** Save layout to localStorage. */
export function saveLayout(layout: TerminalLayout, storageKey: string): void {
  const rearranged = isRearranged(layout, storageKey)
  try {
    localStorage.setItem(storageKey, JSON.stringify(layout))
  } catch {
    // Ignore storage errors (quota, private browsing)
  }
  if (!rearranged) return
  // Notify sync coordinator (strip pairlens: prefix for key)
  const syncKey = storageKey.startsWith(STORAGE_PREFIX)
    ? storageKey.slice(STORAGE_PREFIX.length)
    : storageKey
  emitWrite(syncKey, layout)
}

/** Keep the board a page opens with, unless there is one already. */
export function saveFirstLayout(
  layout: TerminalLayout,
  storageKey: string,
): void {
  try {
    if (localStorage.getItem(storageKey) !== null) return
  } catch {
    return
  }
  saveLayout(layout, storageKey)
}

/** Debounced save — avoids rapid writes during resize dragging. */
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()

export function saveLayoutDebounced(
  layout: TerminalLayout,
  storageKey: string,
  delayMs = 300,
): void {
  const existing = saveTimers.get(storageKey)
  if (existing) clearTimeout(existing)
  saveTimers.set(
    storageKey,
    setTimeout(() => {
      saveLayout(layout, storageKey)
      saveTimers.delete(storageKey)
    }, delayMs),
  )
}
