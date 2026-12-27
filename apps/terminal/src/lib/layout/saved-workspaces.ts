// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The workspaces somebody made and their folders, as they are stored. */
import type { CustomWorkspaceDefinition, WorkspaceFolder } from './types'

export const SAVED_WORKSPACES_KEY = 'pairlens:custom-workspaces'

export type SavedWorkspaces = {
  workspaces: Array<CustomWorkspaceDefinition>
  folders: Array<WorkspaceFolder>
}

export function asSavedWorkspaces(value: unknown): SavedWorkspaces | null {
  // The first format was the list of workspaces and nothing around it.
  if (Array.isArray(value)) return { workspaces: value, folders: [] }
  if (value === null || typeof value !== 'object') return null
  const { workspaces, folders } = value as Partial<SavedWorkspaces>
  if (!Array.isArray(workspaces)) return null
  return { workspaces, folders: Array.isArray(folders) ? folders : [] }
}

export function readSavedWorkspaces(): SavedWorkspaces {
  try {
    const raw = localStorage.getItem(SAVED_WORKSPACES_KEY)
    const saved = raw ? asSavedWorkspaces(JSON.parse(raw)) : null
    if (saved) return saved
  } catch {
    // Damaged, so there is nothing to read.
  }
  return { workspaces: [], folders: [] }
}
