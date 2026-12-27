// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { findPane, putPanes, takePanes } from './moves'
import { layoutId, normalizeLayout } from './utils'
import { isBindingValid } from './variable-utils'
import type {
  LayoutAction,
  LayoutCell,
  LayoutColumn,
  PaneDefinition,
  PaneInstance,
  TerminalLayout,
  WorkspaceConfig,
} from './types'

/** Check if a pane type already exists in the layout (for singleton enforcement). */
export function hasPaneType(layout: TerminalLayout, type: string): boolean {
  return layout.columns.some((col) =>
    col.cells.some((cell) => cell.panes.some((p) => p.type === type)),
  )
}

/**
 * Whether another one of these may go on the board. Most panes are one of a
 * kind; where the workspace has variables, one that shows an instrument can be
 * there once per instrument.
 */
export function canAddPane(
  type: string,
  paneDefinitions: Record<string, PaneDefinition>,
  workspace: WorkspaceConfig | undefined,
  layout: TerminalLayout,
): boolean {
  const def = paneDefinitions[type]
  if (!def?.singleton) return true
  const perInstrument =
    Boolean(workspace?.variables?.length) &&
    def.requires?.includes('workspace:active-pair')
  return Boolean(perInstrument) || !hasPaneType(layout, type)
}

/** Update a specific pane in the layout tree by ID. */
function updatePaneInLayout(
  layout: TerminalLayout,
  paneId: string,
  updater: (pane: PaneInstance) => PaneInstance,
): TerminalLayout {
  let changed = false
  const columns = layout.columns.map((col) => ({
    ...col,
    cells: col.cells.map((cell) => ({
      ...cell,
      panes: cell.panes.map((p) => {
        if (p.id !== paneId) return p
        changed = true
        return updater(p)
      }),
    })),
  }))
  return changed ? { ...layout, columns } : layout
}

/** Create a new pane instance, auto-binding to the least-used pair variable. */
export function createPaneInstance(
  paneType: string,
  paneDefinitions: Record<string, PaneDefinition>,
  workspace: WorkspaceConfig | undefined,
  layout: TerminalLayout,
  overrides?: Record<string, unknown>,
): PaneInstance {
  const pane: PaneInstance = { id: layoutId(), type: paneType }
  if (overrides) pane.overrides = overrides
  const def = paneDefinitions[paneType]
  if (
    def?.requires?.includes('workspace:active-pair') &&
    workspace?.variables?.length
  ) {
    const pairVars = workspace.variables.filter((v) => v.type === 'pair')
    if (pairVars.length === 1) {
      pane.bindings = { 'active-pair': pairVars[0].name }
    } else if (pairVars.length > 1) {
      // Count how many existing panes are bound to each pair variable
      const usageCounts = new Map<string, number>()
      for (const v of pairVars) usageCounts.set(v.name, 0)
      for (const col of layout.columns) {
        for (const cell of col.cells) {
          for (const p of cell.panes) {
            const bound = p.bindings?.['active-pair']
            if (bound && usageCounts.has(bound)) {
              usageCounts.set(bound, usageCounts.get(bound)! + 1)
            }
          }
        }
      }
      // Pick the variable with the fewest bindings
      let leastUsed = pairVars[0].name
      let leastCount = Infinity
      for (const [name, count] of usageCounts) {
        if (count < leastCount) {
          leastCount = count
          leastUsed = name
        }
      }
      pane.bindings = { 'active-pair': leastUsed }
    }
  }
  return pane
}

/** Close a pane. The last one leaves an empty board rather than no board. */
function withoutPane(layout: TerminalLayout, paneId: string): TerminalLayout {
  const left = takePanes(layout, [paneId])
  if (left.columns.length > 0) return left
  return {
    ...layout,
    columns: layout.columns.slice(0, 1).map((column) => ({
      ...column,
      widthPercent: 100,
      cells: column.cells.slice(0, 1).map((cell) => ({
        ...cell,
        panes: [],
        activeTabIndex: 0,
        heightPercent: 100,
      })),
    })),
  }
}

/**
 * Put a closed pane back where it was.
 *
 * Nothing moved since: the board goes back exactly, sizes included. Something
 * did: only the pane comes back, into the closest thing left to its old place,
 * so an undo never throws away what was done after the close.
 */
function restorePane(
  state: TerminalLayout,
  before: TerminalLayout,
  paneId: string,
): TerminalLayout {
  const was = findPane(before, paneId)
  if (!was || findPane(state, paneId)) return state
  if (JSON.stringify(state) === JSON.stringify(withoutPane(before, paneId))) {
    return before
  }

  const { pane } = was
  const sameCell = state.columns.some((col) =>
    col.cells.some((cell) => cell.id === was.cell.id),
  )
  if (sameCell) {
    return {
      ...state,
      columns: state.columns.map((col) => ({
        ...col,
        cells: col.cells.map((cell) => {
          if (cell.id !== was.cell.id) return cell
          const at = Math.min(was.index, cell.panes.length)
          return {
            ...cell,
            panes: [...cell.panes.slice(0, at), pane, ...cell.panes.slice(at)],
            activeTabIndex: at,
          }
        }),
      })),
    }
  }

  const cell: LayoutCell = { ...was.cell, panes: [pane], activeTabIndex: 0 }
  const columns = [...state.columns]
  const columnAt = columns.findIndex((col) => col.id === was.column.id)
  if (columnAt !== -1) {
    const cells = [...columns[columnAt].cells]
    cells.splice(was.column.cells.indexOf(was.cell), 0, cell)
    columns[columnAt] = { ...columns[columnAt], cells }
  } else {
    columns.splice(before.columns.indexOf(was.column), 0, {
      ...was.column,
      cells: [{ ...cell, heightPercent: 100 }],
    })
  }
  return normalizeLayout({ ...state, columns })
}

/**
 * Take back a move. The board as it was, sizes included, unless something
 * else changed since: then only the panes that moved go back.
 */
function undoMove(
  state: TerminalLayout,
  before: TerminalLayout,
  after: TerminalLayout,
  paneIds: ReadonlyArray<string>,
): TerminalLayout {
  if (sameBoard(state, after)) {
    // In a row the move did not touch, the tab you opened since stays open.
    const now = new Map(
      state.columns.flatMap(({ cells }) =>
        cells.map((cell) => [cell.id, cell]),
      ),
    )
    const names = (cell?: LayoutCell) => cell?.panes.map((p) => p.id).join()
    return {
      ...before,
      columns: before.columns.map((column) => ({
        ...column,
        cells: column.cells.map((cell) => {
          const same = now.get(cell.id)
          return same && names(same) === names(cell)
            ? { ...cell, activeTabIndex: same.activeTabIndex }
            : cell
        }),
      })),
    }
  }
  return paneIds
    .filter((id) => findPane(state, id))
    .reduce(
      (board, id) => restorePane(takePanes(board, [id]), before, id),
      state,
    )
}

/** Which tab is open does not count: reading is not rearranging. */
export function sameBoard(a: TerminalLayout, b: TerminalLayout): boolean {
  const plain = (layout: TerminalLayout) =>
    JSON.stringify(layout, (key, value: unknown) =>
      key === 'activeTabIndex' ? undefined : value,
    )
  return plain(a) === plain(b)
}

export function layoutReducer(
  state: TerminalLayout,
  action: LayoutAction,
  paneDefinitions: Record<string, PaneDefinition>,
  workspace?: WorkspaceConfig,
): TerminalLayout {
  switch (action.type) {
    case 'MOVE_PANES': {
      const panes = action.paneIds.flatMap(
        (id) => findPane(state, id)?.pane ?? [],
      )
      if (panes.length === 0) return state
      return putPanes(state, panes, action.target, action.lead, action.ids)
    }

    case 'PLACE_PANE': {
      return putPanes(
        state,
        [action.pane],
        action.target,
        action.pane.id,
        action.ids,
      )
    }

    case 'UNDO_MOVE': {
      return undoMove(state, action.before, action.after, action.paneIds)
    }

    case 'RESIZE_COLUMNS': {
      if (action.widths.length !== state.columns.length) return state
      return {
        ...state,
        columns: state.columns.map((col, i) => ({
          ...col,
          widthPercent: action.widths[i],
        })),
      }
    }

    case 'RESIZE_CELLS': {
      return {
        ...state,
        columns: state.columns.map((col) => {
          if (col.id !== action.columnId) return col
          if (action.heights.length !== col.cells.length) return col
          return {
            ...col,
            cells: col.cells.map((cell, i) => ({
              ...cell,
              heightPercent: action.heights[i],
            })),
          }
        }),
      }
    }

    case 'ADD_PANE': {
      if (!canAddPane(action.paneType, paneDefinitions, workspace, state)) {
        return state
      }

      const newPane = createPaneInstance(
        action.paneType,
        paneDefinitions,
        workspace,
        state,
        action.overrides,
      )
      return {
        ...state,
        columns: state.columns.map((col) => ({
          ...col,
          cells: col.cells.map((cell) => {
            if (cell.id !== action.targetCellId) return cell
            // If the cell only has empty placeholders, replace them
            const hasOnlyEmpty =
              cell.panes.length > 0 &&
              cell.panes.every((p) => p.type === 'empty')
            const panes = hasOnlyEmpty ? [newPane] : [...cell.panes, newPane]
            return { ...cell, panes, activeTabIndex: panes.length - 1 }
          }),
        })),
      }
    }

    case 'ADD_PANE_NEW_COLUMN': {
      if (!canAddPane(action.paneType, paneDefinitions, workspace, state)) {
        return state
      }

      const newColumn: LayoutColumn = {
        id: layoutId(),
        widthPercent: 25, // will be normalized
        cells: [
          {
            id: layoutId(),
            panes: [
              createPaneInstance(
                action.paneType,
                paneDefinitions,
                workspace,
                state,
              ),
            ],
            activeTabIndex: 0,
            heightPercent: 100,
          },
        ],
      }

      const columns = [...state.columns]
      columns.splice(action.columnIndex, 0, newColumn)
      return normalizeLayout({ ...state, columns })
    }

    case 'REMOVE_PANE': {
      return withoutPane(state, action.paneId)
    }

    case 'RESTORE_PANE':
      return restorePane(state, action.before, action.paneId)

    case 'SET_ACTIVE_TAB': {
      return {
        ...state,
        columns: state.columns.map((col) => ({
          ...col,
          cells: col.cells.map((cell) => {
            if (cell.id !== action.cellId) return cell
            if (action.tabIndex < 0 || action.tabIndex >= cell.panes.length)
              return cell
            return { ...cell, activeTabIndex: action.tabIndex }
          }),
        })),
      }
    }

    case 'APPLY_PRESET': {
      return normalizeLayout(action.layout)
    }

    case 'SET_PANE_OVERRIDE': {
      return updatePaneInLayout(state, action.paneId, (pane) => ({
        ...pane,
        overrides: { ...pane.overrides, [action.slot]: action.value },
      }))
    }

    case 'CLEAR_PANE_OVERRIDE': {
      return updatePaneInLayout(state, action.paneId, (pane) => {
        if (!pane.overrides) return pane
        const { [action.slot]: _, ...rest } = pane.overrides
        return {
          ...pane,
          overrides: Object.keys(rest).length > 0 ? rest : undefined,
        }
      })
    }

    case 'SET_PANE_BINDING': {
      return updatePaneInLayout(state, action.paneId, (pane) => ({
        ...pane,
        bindings: { ...pane.bindings, [action.slot]: action.variableName },
      }))
    }

    case 'CLEAR_PANE_BINDING': {
      return updatePaneInLayout(state, action.paneId, (pane) => {
        if (!pane.bindings) return pane
        const { [action.slot]: _, ...rest } = pane.bindings
        return {
          ...pane,
          bindings: Object.keys(rest).length > 0 ? rest : undefined,
        }
      })
    }

    case 'RECONCILE_BINDINGS': {
      let changed = false
      const columns = state.columns.map((col) => ({
        ...col,
        cells: col.cells.map((cell) => ({
          ...cell,
          panes: cell.panes.map((pane) => {
            if (!pane.bindings) return pane
            const kept = Object.entries(pane.bindings).filter(([slot, name]) =>
              isBindingValid(slot, name, action.variables),
            )
            if (kept.length === Object.keys(pane.bindings).length) return pane
            changed = true
            return {
              ...pane,
              bindings: kept.length > 0 ? Object.fromEntries(kept) : undefined,
            }
          }),
        })),
      }))
      return changed ? { ...state, columns } : state
    }

    default: {
      const _exhaustive: never = action
      void _exhaustive
      return state
    }
  }
}
