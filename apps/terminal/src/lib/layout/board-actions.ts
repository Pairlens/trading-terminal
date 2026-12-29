// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The board on screen, as actions the assistant can run ────────────
//
// `workspace-authoring-tools.ts` builds saved workspaces from anywhere. This
// is the board somebody is looking at: what is on it and what each panel
// shows, one more, one less, another pair on one of them, or all of it anew.
//
// A panel is of the board's own pair unless it says otherwise. On a page that
// pair is in the address, on a workspace it is a variable, and in both the
// panels that follow it are never written down with a copy of it: changing the
// pair has to go on moving the chart, the book and the ticket together.

import { z } from 'zod'

import { bindPanes } from './save-workspace'
import { canAddPane } from './reducer'
import { layoutFromSpec, layoutToSpec, paneToSpec } from './layout-spec'
import { layoutId } from './utils'
import { MAX_COLUMNS, findPane } from './moves'
import {
  PAIR_SLOT,
  TIMEFRAME_SLOT,
  firstPairOn,
  followBoardPair,
} from './several-charts'
import type { LayoutSpecPane, PaneReading, ReadVariable } from './layout-spec'
import type {
  LayoutAction,
  PaneDefinition,
  PaneInstance,
  TerminalLayout,
  WorkspaceConfig,
} from './types'
import type { ActivePairState } from '@/lib/active-pair-context'
import type { AssistantAction } from '@/lib/assistant-core/types'
import type { LayoutArg, paneReader } from '@/lib/assistant-core/board-panes'
import { LAYOUT_SCHEMA, PANE_SHOWS } from '@/lib/assistant-core/board-panes'

/** The board as it stands when an action runs. */
export type BoardNow = {
  layout: TerminalLayout
  definitions: Record<string, PaneDefinition>
  workspace: WorkspaceConfig
  /** What the panels that say nothing else are of. */
  pair: ActivePairState | null
  /** The workspace variable that pair is in. A page has it in its address. */
  variable: string | undefined
  valueOf: ReadVariable
  /** The timeframe of the chart in use. */
  timeframe: string
}

export type BoardActionDeps = {
  now: () => BoardNow
  dispatch: (action: LayoutAction) => void
  applyBoard: (layout: TerminalLayout) => void
  read: ReturnType<typeof paneReader>
  /** It arrives lit, so nobody has to look for it. */
  light: (paneType: string) => void
}

/** The word a pane is given to go back to the board's pair. */
const BOARD = 'board'

const samePlace = (a: ActivePairState | null, b: ActivePairState | null) =>
  a !== null && a.pairKey === b?.pairKey && a.market === b.market

const describe = (
  { valueOf, variable }: BoardNow,
  pane: PaneInstance,
): Exclude<LayoutSpecPane, string> => {
  const shown = paneToSpec(pane, valueOf, variable)
  return typeof shown === 'string' ? { type: shown } : shown
}

/** Put the panes of a written board on this one. */
function placeOn(board: BoardNow, written: TerminalLayout): TerminalLayout {
  if (board.workspace.id === undefined) {
    return followBoardPair(written, board.pair, board.timeframe)
  }
  if (board.variable) {
    return bindPanes(
      followBoardPair(written, board.pair),
      board.definitions,
      board.workspace.variables ?? [],
    )
  }
  // Nothing to follow here: a panel that says nothing is of the first pair
  // the board names, and that has to be written on it.
  const pair = firstPairOn(written) ?? board.pair
  const settled = bindPanes(
    written,
    board.definitions,
    board.workspace.variables ?? [],
  )
  if (!pair) return settled
  return {
    ...settled,
    columns: settled.columns.map((column) => ({
      ...column,
      cells: column.cells.map((cell) => ({
        ...cell,
        panes: cell.panes.map((pane) =>
          !pane.overrides?.[PAIR_SLOT] &&
          board.definitions[pane.type]?.requires?.includes(
            'workspace:active-pair',
          )
            ? { ...pane, overrides: { ...pane.overrides, [PAIR_SLOT]: pair } }
            : pane,
        ),
      })),
    })),
  }
}

type Shows = { pair?: string; market?: string; timeframe?: string }

export function buildBoardActions({
  now,
  dispatch,
  applyBoard,
  read,
  light,
}: BoardActionDeps): Array<AssistantAction> {
  /** What a pane was told to show, if it is a pane that can be told. */
  const readFor = (type: string, shows: Shows): PaneReading => {
    if (!shows.pair && !shows.timeframe) return { overrides: {} }
    const { definitions } = now()
    return definitions[type]?.requires?.includes('workspace:active-pair')
      ? read(shows)
      : {
          error: `'${type}' is not about one market, so it takes no pair and no timeframe.`,
        }
  }

  return [
    {
      name: 'list_workspace_panes',
      description:
        'List the panes on the workspace the user is looking at with what each one shows, and every pane type that could be added. A pane listed without a pair follows the board’s own pair. Call this before add_pane so you use a real type id. For what each pane type actually shows, call list_pane_types.',
      inputSchema: z.object({}),
      execute: () => {
        const board = now()
        return {
          pair: board.pair,
          open: board.layout.columns.flatMap((column) =>
            column.cells.flatMap((cell) =>
              cell.panes.map((pane) => ({
                id: pane.id,
                ...describe(board, pane),
              })),
            ),
          ),
          available: Object.values(board.definitions)
            .filter((def) => def.unlisted !== true)
            .map((def) => def.type),
        }
      },
    },
    {
      name: 'add_pane',
      description:
        'Add a pane to the workspace the user is looking at. Use a type id from list_workspace_panes. It lands in a new column on the right. There can be several charts, each with a pair of its own. For more than two at once, apply_board_layout gives a better arrangement.',
      inputSchema: z.object({
        paneType: z
          .string()
          .describe('A pane type id, e.g. orderbook, trades, watchlist'),
        ...PANE_SHOWS,
      }),
      execute: ({ paneType, ...shows }: { paneType: string } & Shows) => {
        const board = now()
        const { definitions, workspace, layout } = board
        if (!(paneType in definitions)) {
          return {
            error: `'${paneType}' is not a pane type on this workspace. Call list_workspace_panes for the available ids.`,
          }
        }
        if (!canAddPane(paneType, definitions, workspace, layout)) {
          return {
            error: `There is room for only one '${paneType}' here, and it is already on the board.`,
          }
        }
        if (layout.columns.length >= MAX_COLUMNS) {
          return {
            error: `The board already has ${MAX_COLUMNS} columns, which is all it can show. Rearrange it with apply_board_layout, or remove a pane first.`,
          }
        }
        const reading = readFor(paneType, shows)
        if ('error' in reading) return reading
        const overrides = { ...reading.overrides }
        const place = (overrides[PAIR_SLOT] ?? null) as ActivePairState | null
        if (samePlace(place, board.pair)) delete overrides[PAIR_SLOT]

        const paneId = layoutId()
        dispatch({
          type: 'ADD_PANE_NEW_COLUMN',
          paneType,
          columnIndex: MAX_COLUMNS,
          overrides,
          paneId,
        })
        light(paneType)
        return {
          added: paneType,
          paneId,
          shows: place ?? board.pair,
          note: `It is on screen and lit up. Name it in your reply as a link: [its name](#show/pane:${paneType}).`,
        }
      },
    },
    {
      name: 'set_pane_pair',
      description:
        'Change what one pane on the board shows: its pair, its timeframe, or both. Only that pane changes. Use it to point one of several charts at another coin.',
      inputSchema: z.object({
        paneId: z.string().describe('A pane id from list_workspace_panes'),
        ...PANE_SHOWS,
        pair: z
          .string()
          .optional()
          .describe(
            `The pair, e.g. ETH-USDT or ETH, or "${BOARD}" to follow the board’s own pair again.`,
          ),
      }),
      execute: ({ paneId, ...shows }: { paneId: string } & Shows) => {
        const board = now()
        const pane = findPane(board.layout, paneId)?.pane
        if (!pane) {
          return { error: `There is no pane '${paneId}' on this workspace.` }
        }
        const back = shows.pair?.trim().toLowerCase() === BOARD
        if (back && !board.pair) {
          return { error: 'This board has no pair of its own to follow.' }
        }
        const reading = readFor(pane.type, {
          ...shows,
          pair: back ? undefined : shows.pair,
        })
        if ('error' in reading) return reading

        if (back) {
          dispatch(
            board.variable
              ? {
                  type: 'SET_PANE_BINDING',
                  paneId,
                  slot: PAIR_SLOT,
                  variableName: board.variable,
                }
              : { type: 'CLEAR_PANE_OVERRIDE', paneId, slot: PAIR_SLOT },
          )
        }
        for (const slot of [PAIR_SLOT, TIMEFRAME_SLOT]) {
          const value = reading.overrides[slot]
          if (value !== undefined) {
            dispatch({ type: 'SET_PANE_OVERRIDE', paneId, slot, value })
          }
        }
        return {
          paneId,
          type: pane.type,
          shows: reading.overrides[PAIR_SLOT] ?? (back ? board.pair : 'same'),
          timeframe: reading.overrides[TIMEFRAME_SLOT] ?? 'same',
        }
      },
    },
    {
      name: 'remove_pane',
      description:
        'Remove a pane from the workspace the user is looking at, by the pane id from list_workspace_panes.',
      inputSchema: z.object({
        paneId: z.string().describe('A pane id from list_workspace_panes'),
      }),
      execute: ({ paneId }: { paneId: string }) => {
        if (!findPane(now().layout, paneId)) {
          return { error: `There is no pane '${paneId}' on this workspace.` }
        }
        dispatch({ type: 'REMOVE_PANE', paneId })
        return { removed: paneId }
      },
    },
    {
      name: 'apply_board_layout',
      // Approval-gated, unlike add_pane: this throws away an
      // arrangement the user may have spent a while on, and the card
      // shows them the geometry before it lands.
      needsApproval: true,
      description:
        'Rebuild the board the user is looking at, replacing every pane on it. Use this to restructure a board in one step rather than a dozen add_pane calls. Call list_pane_types first. Panes that name no pair follow the board’s own; to compare coins, give every chart its pair. To build a NEW saved workspace instead of changing this one, use create_workspace.',
      inputSchema: z.object({ layout: LAYOUT_SCHEMA }),
      execute: ({ layout: spec }: { layout: LayoutArg }) => {
        const board = now()
        const { definitions, workspace, valueOf, variable } = board
        const built = layoutFromSpec(spec, definitions, { workspace, read })
        if ('error' in built) return built
        const placed = placeOn(board, built.layout)
        applyBoard(placed)
        return {
          applied: layoutToSpec(placed, valueOf, variable),
          pair: board.pair,
          note: 'The board on screen now has this geometry. It is saved as the user’s arrangement for this surface. A pane without a pair follows the board’s own.',
        }
      },
    },
  ]
}
