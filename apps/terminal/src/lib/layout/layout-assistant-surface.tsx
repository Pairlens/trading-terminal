// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The workspace, published to the assistant ────────────────────────
//
// The first surface to publish real ACTIONS rather than just context,
// and a good demonstration of why the registry exists: the layout
// reducer lives below the routed content, so "add an order book to my
// workspace" cannot be a global tool. It can only be offered by the
// board that is currently mounted, which is exactly what this does.
//
// What can be done with the board itself is in `board-actions.ts`, which
// takes the board as it stands. This file is where it stands.
//
// Mounted inside LayoutProvider, so it withdraws itself the moment the
// user leaves a board.
//
// Building a board is the other half, and it lives one level up in
// `assistant-core/workspace-authoring-surface.tsx`: the pane catalogue
// and the saved-workspace tree are not about the screen, so they are
// published from above the routes. What has to stay here is anything
// that acts on THIS board — including replacing its whole geometry, and
// saving what the user has assembled as a workspace of their own.

import { useMemo, useRef } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { usePaneRegistry } from './pane-registry'
import { useLayout } from './context'
import { useWorkspace } from './workspace-context'
import { useOptionalWorkspaceVariables } from './workspace-variables-context'
import { buildBoardActions } from './board-actions'
import { boardVariableOf, timeframeInUse } from './several-charts'
import {
  uniqueWorkspaceName,
  workspaceParamsFromLayout,
} from './save-workspace'
import type { BoardNow } from './board-actions'
import type { ActivePairState } from '@/lib/active-pair-context'
import type { AssistantAction } from '@/lib/assistant-core/types'
import { paneReader } from '@/lib/assistant-core/board-panes'
import { toMarketDataHandle } from '@/lib/assistant-core/client-tools'
import { useAssistantSurfaceRegistry } from '@/lib/assistant-core/surface-registry'
import { useMarketData } from '@/lib/market-data-provider'
import { useAssistantSurface } from '@/lib/assistant-core/use-assistant-surface'
import { useActivePair } from '@/lib/active-pair-context'
import { useActiveWallet } from '@/lib/active-wallet-context'
import { requestPendingSpotlight } from '@/stores/ai-spotlight-store'
import { useCustomWorkspacesStore } from '@/stores/custom-workspaces-store'
import {
  DEFAULT_WORKSPACE_ICON,
  WORKSPACE_ICONS,
} from '@/lib/layout/workspace-icons'
import { track } from '@/lib/analytics-events'
import { workspaceAnalyticsKind } from '@/lib/analytics-panels'

export function LayoutAssistantSurface() {
  const { layout, dispatch, applyBoard } = useLayout()
  const registry = usePaneRegistry()
  const workspace = useWorkspace()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { activePair } = useActivePair()
  const { activeWallet } = useActiveWallet()

  const variables = useOptionalWorkspaceVariables()
  const marketData = useMarketData()
  const surfaces = useAssistantSurfaceRegistry()

  // Read when an action runs rather than closed over: the model may add three
  // panes in one turn, and the second call must see what the first one did.
  const board = (): BoardNow => {
    const variable = boardVariableOf(workspace.variables)
    const values = variables?.store.getState().values ?? {}
    return {
      layout,
      definitions: registry.getDefinitions(),
      workspace,
      variable,
      valueOf: (name) => values[name],
      pair:
        ((variable ? values[variable] : activePair) as
          ActivePairState | undefined) ?? null,
      timeframe: timeframeInUse(),
    }
  }
  const latest = useRef({ board, dispatch, applyBoard, marketData })
  latest.current = { board, dispatch, applyBoard, marketData }

  const boardActions = useMemo(
    () =>
      buildBoardActions({
        now: () => latest.current.board(),
        dispatch: (action) => latest.current.dispatch(action),
        applyBoard: (next) => latest.current.applyBoard(next),
        read: paneReader({
          getMarketData: () => toMarketDataHandle(latest.current.marketData),
          getFocus: () =>
            latest.current.board().pair
              ? {
                  pair: latest.current.board().pair?.pairKey,
                  market: latest.current.board().pair?.market,
                }
              : surfaces.getFocus(),
        }),
        light: (paneType) => requestPendingSpotlight(`pane:${paneType}`),
      }),
    [surfaces],
  )

  const actions = useMemo<Array<AssistantAction>>(
    () => [
      ...boardActions,
      {
        name: 'save_current_workspace',
        description:
          'Save the board the user is looking at as a workspace of their own, in the sidebar tree. Panes that follow the on-screen pair or account are wired to the new workspace’s variables, seeded with what is on screen.',
        inputSchema: z.object({
          name: z.string().describe('What to call it'),
          description: z.string().optional(),
          icon: z
            .string()
            .optional()
            .describe(
              `A lucide icon name. One of: ${Object.keys(WORKSPACE_ICONS).join(', ')}.`,
            ),
          open: z
            .boolean()
            .optional()
            .describe('Open the saved copy right away. Defaults to true.'),
        }),
        execute: ({
          name,
          description,
          icon,
          open,
        }: {
          name: string
          description?: string
          icon?: string
          open?: boolean
        }) => {
          if (!name.trim()) return { error: 'A workspace needs a name.' }
          const store = useCustomWorkspacesStore.getState()
          store.load()
          const taken = useCustomWorkspacesStore
            .getState()
            .workspaces.map((entry) => entry.name)
          const id = useCustomWorkspacesStore.getState().createWorkspace(
            workspaceParamsFromLayout({
              layout,
              paneDefinitions: registry.getDefinitions(),
              variables: workspace.variables,
              name: uniqueWorkspaceName(name.trim(), taken),
              description: description?.trim() || undefined,
              icon:
                icon && icon in WORKSPACE_ICONS ? icon : DEFAULT_WORKSPACE_ICON,
              activePair,
              activeWallet,
              // "Account", not "Wallet": outside the DEX connectors a
              // wallet variable resolves to a connected exchange account.
              labels: {
                pair: t('workspace.variables.typePair'),
                wallet: t('accounts.account'),
              },
            }),
          )
          track('workspace_layout_saved', {
            workspace: workspaceAnalyticsKind(workspace.storageKey),
            mode: 'new',
          })
          if (open !== false) {
            void navigate({
              to: '/workspace/$workspaceId',
              params: { workspaceId: id },
            })
          }
          return { workspaceId: id, url: `/workspace/${id}` }
        },
      },
    ],
    [
      boardActions,
      layout,
      registry,
      workspace,
      navigate,
      t,
      activePair,
      activeWallet,
    ],
  )

  useAssistantSurface({
    id: 'workspace-layout',
    // Below the chart: the chart is what "this" usually means, but the
    // board is the thing that can be rearranged.
    getPriority: () => 20,
    getActions: () => actions,
    getContext: () => ({
      summary: `The user is on a workspace board with ${layout.columns.reduce(
        (total, column) =>
          total +
          column.cells.reduce((cells, cell) => cells + cell.panes.length, 0),
        0,
      )} panes. It can be rearranged with add_pane, remove_pane and set_pane_pair, rebuilt in one step with apply_board_layout, or saved to their own workspaces with save_current_workspace.`,
    }),
  })

  return null
}
