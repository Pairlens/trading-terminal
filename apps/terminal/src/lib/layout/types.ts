// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { LocalizedText } from '@pairlens/shared/localized-text'
import type { DropTarget } from './moves'

export type PaneType = string

export type PaneCategory = string

export type PaneDefinition = {
  type: string
  labelKey: string // i18n translation key (resolved via t() at render time)
  /**
   * The manifest's own inline strings, kept beside the catalog keys because a
   * third-party plugin cannot add a catalog entry. Without them the picker
   * rendered `plugin.acme.flow` where a name belonged, and a panel nobody can
   * name is a panel nobody can search for.
   */
  label?: LocalizedText
  description?: LocalizedText
  icon: string // lucide icon name
  preview?: string // PanePreviewArchetype id — the schematic the picker draws
  descriptionKey?: string // i18n translation key for pane description
  category?: PaneCategory
  minHeight?: number // px
  singleton?: boolean // only one instance allowed
  compact?: boolean // skip pane header when solo in a cell
  fitContent?: boolean // size to content height instead of filling available space
  requires?: Array<string> // 'workspace:*' for context, CapabilityId for data
  requiredAccessLevel?: string // subscription tier required (e.g. 'pro', 'max')
  requiresDesktop?: boolean // only functional inside the Tauri desktop app
  unlisted?: boolean // opens on boards that have it, offered to nobody
  /**
   * Drawn by a sandboxed plugin through remote UI. The header marks it, so
   * a plugin's pane can never pass for one of the terminal's own.
   */
  remote?: boolean
}

export type PaneInstance = {
  id: string
  type: string
  bindings?: Record<string, string> // slot → variable name (e.g. 'active-pair' → '$coin1')
  overrides?: Record<string, unknown> // slot → literal value (e.g. 'active-pair' → { pairKey, market })
}

/**
 * The override slot for what a panel is showing, for a panel with tabs of its
 * own. Two of them on one board each keep theirs.
 */
export const PANE_VIEW_SLOT = 'view'

export type LayoutCell = {
  id: string
  panes: Array<PaneInstance> // 1+ panes; >1 renders as tabs
  activeTabIndex: number
  heightPercent: number
}

export type LayoutColumn = {
  id: string
  cells: Array<LayoutCell>
  widthPercent: number
}

export type TerminalLayout = {
  version: 1
  columns: Array<LayoutColumn>
}

export type LayoutAction =
  | {
      type: 'MOVE_PANES'
      paneIds: ReadonlyArray<string>
      /** Which of them is open where they land. */
      lead: string
      target: DropTarget
      /** Names for a new cell and column, chosen by whoever is drawing it. */
      ids: { cellId: string; columnId: string }
    }
  | {
      // A panel that was not on the board yet.
      type: 'PLACE_PANE'
      pane: PaneInstance
      target: DropTarget
      ids: { cellId: string; columnId: string }
    }
  | {
      type: 'UNDO_MOVE'
      paneIds: ReadonlyArray<string>
      before: TerminalLayout
      after: TerminalLayout
    }
  | { type: 'RESIZE_COLUMNS'; widths: Array<number> }
  | { type: 'RESIZE_CELLS'; columnId: string; heights: Array<number> }
  | {
      type: 'ADD_PANE'
      paneType: PaneType
      targetCellId: string
      overrides?: Record<string, unknown>
    }
  | { type: 'ADD_PANE_NEW_COLUMN'; paneType: PaneType; columnIndex: number }
  | { type: 'REMOVE_PANE'; paneId: string }
  | {
      // Undo of a close. `before` is the board as it was with the pane on it.
      type: 'RESTORE_PANE'
      paneId: string
      before: TerminalLayout
    }
  | { type: 'SET_ACTIVE_TAB'; cellId: string; tabIndex: number }
  | { type: 'APPLY_PRESET'; layout: TerminalLayout }
  | { type: 'SET_PANE_OVERRIDE'; paneId: string; slot: string; value: unknown }
  | { type: 'CLEAR_PANE_OVERRIDE'; paneId: string; slot: string }
  | {
      type: 'SET_PANE_BINDING'
      paneId: string
      slot: string
      variableName: string
    }
  | { type: 'CLEAR_PANE_BINDING'; paneId: string; slot: string }
  | {
      // Drop bindings to variables that were deleted or retyped
      type: 'RECONCILE_BINDINGS'
      variables: Array<WorkspaceVariableDefinition>
    }

export type ScreenPresetGroup = {
  label: string
  icon: string // lucide icon name
  presets: Array<{ key: string; label: string; layout: TerminalLayout }>
}

export type WorkspaceVariableType = 'pair' | 'timeframe' | 'wallet' | 'string'

export type WorkspaceVariableDefinition = {
  name: string // always starts with '$', e.g. '$coin1'
  label: string // display name
  type: WorkspaceVariableType
  defaultValue?: unknown
}

export type WorkspaceConfig = {
  id?: string // needed for custom workspace persistence key
  storageKey: string
  defaultPreset: TerminalLayout
  /** What it opens on in an ultrawide window. See `default-layout.ts`. */
  widePreset?: TerminalLayout
  presets: Record<string, { label: string; layout: TerminalLayout }>
  screenPresets?: Array<ScreenPresetGroup>
  variables?: Array<WorkspaceVariableDefinition>
  // The instrument class this workspace serves — narrows its preset menu to
  // layouts built for that class and tailors the Workspace Store link its
  // menus emit. Set on every pair workspace and on every Discovery section.
  // Absent on custom workspaces, which span whatever the user puts in them.
  assetClass?: string
  // Which route menu this workspace draws quick-apply presets for. Set on the
  // pair and discovery routes so plugin-contributed workspaces can join
  // `presets` reactively; absent on custom workspaces, which offer none.
  presetContext?: 'pair' | 'discovery'
}

export type CustomWorkspaceDefinition = {
  id: string
  name: string
  description?: string
  icon?: string // lucide icon name
  variables: Array<WorkspaceVariableDefinition>
  defaultLayout: TerminalLayout
  /** The store desk this was copied from, so the store can say you have it. */
  templateId?: string
  folderId?: string | null // null/undefined = root level
  order?: number
  createdAt: number
  updatedAt: number
}

export type WorkspaceFolder = {
  id: string
  name: string
  parentId: string | null // null = root level
  order: number
}
