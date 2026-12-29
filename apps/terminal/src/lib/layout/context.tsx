// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react'

import { LayoutTemplate, Undo2 } from 'lucide-react'

import {
  canAddPane,
  createPaneInstance,
  layoutReducer,
  sameBoard,
} from './reducer'
import { isSameArrangement } from './arrangement'
import { MOVE_KIND, findPane } from './moves'
import { loadLayout, saveFirstLayout, saveLayoutDebounced } from './persistence'
import {
  CHART,
  PAIR_SLOT,
  TIMEFRAME_SLOT,
  chartsOf,
  hasOwnTimeframe,
  pageStreamTaken,
  secondChartStart,
  timeframeInUse,
} from './several-charts'
import { isValidLayout, layoutId, normalizeLayout } from './utils'
import { useWorkspace } from './workspace-context'
import { usePaneRegistry } from './pane-registry'
import { LayoutAssistantSurface } from './layout-assistant-surface'
import type { ReactNode, RefObject } from 'react'
import type { DropTarget } from './moves'
import type { LayoutAction, PaneInstance, TerminalLayout } from './types'
import { WebPanesOfBoard } from '@/components/web-panel/web-panes-of-board'
import { MOVE_COLOR, MOVE_ICON } from '@/components/layout/board/move-picture'
import { track } from '@/lib/analytics-events'
import i18n from '@/lib/i18n'
import { localizedText } from '@/lib/plugin-text'
import { MESSAGE_UNDO_MS, say } from '@/lib/messages'
import { onHydrate } from '@/lib/sync/sync-channel'
import { webTabName } from '@/lib/web-panel/tab-name'
import {
  reportLayoutSnapshot,
  reportVisiblePanes,
  visiblePaneTypes,
  workspaceAnalyticsKind,
} from '@/lib/analytics-panels'
import { useAskPairStore } from '@/stores/ask-pair-store'
import { usePaneAddRequestStore } from '@/stores/pane-add-request-store'

/** Panels on their way to a place, off wherever they were. */
export type PanelMove = {
  panes: ReadonlyArray<PaneInstance>
  /** Which of them is open where they land. */
  lead: string
  target: DropTarget
  ids: { cellId: string; columnId: string }
  /** It was not on the board yet. */
  fresh?: boolean
}

/** What the board on screen does for whoever adds a panel. */
export type BoardDoor = {
  /** It is in your hand from here on: at the pointer, or at a given spot. */
  take: (
    pane: PaneInstance,
    at: { x: number; y: number } | null,
    sticky: boolean,
  ) => void
}

/** One at a time: a new move takes the place of the last one's message. */
export const MOVED_MESSAGE = 'pane-moved'

/** A second chart is there to show something else, so ask what. */
const askWhatItIsOf = (pane: PaneInstance, before: TerminalLayout) => {
  if (pane.type !== CHART || pane.overrides?.[PAIR_SLOT]) return
  if (chartsOf(before).length > 0) useAskPairStore.getState().ask(pane.id)
}

type LayoutContextValue = {
  layout: TerminalLayout
  dispatch: (action: LayoutAction) => void
  /**
   * Put another board in the place of this one, and say so with a way back:
   * whoever arranged the one on screen may only be looking. `id` and `name`
   * are the ready-made board's, when it is one.
   */
  applyBoard: (
    board: TerminalLayout,
    preset?: { id: string; name: string },
  ) => void
  /** Put panels in a place, and say so with a way back. */
  movePanes: (move: PanelMove) => void
  /**
   * Hand somebody a new panel. It stays in the hand until a place is clicked,
   * or, dragged out of a list, until it is let go over one.
   */
  addPane: (
    type: string,
    options?: {
      at?: { x: number; y: number }
      dragged?: boolean
      /** What it starts with, like the website of a Web panel. */
      overrides?: Record<string, unknown>
    },
  ) => void
  /** Filled in by the board while there is one. */
  board: RefObject<BoardDoor | null>
}

export const LayoutContext = createContext<LayoutContextValue | null>(null)

export function LayoutProvider({ children }: { children: ReactNode }) {
  const workspace = useWorkspace()
  const registry = usePaneRegistry()

  const [layout, rawDispatch] = useReducer(
    (state: TerminalLayout, action: LayoutAction) =>
      layoutReducer(state, action, registry.getDefinitions(), workspace),
    null,
    () => loadLayout(workspace),
  )

  const workspaceRef = useRef(workspace)
  workspaceRef.current = workspace

  // Pre-action layout for analytics lookups inside the stable dispatch
  // callback (SET_ACTIVE_TAB doesn't change pane identity, so resolving
  // against the previous state is safe).
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const registryRef = useRef(registry)
  registryRef.current = registry

  const nameOf = useCallback((pane: PaneInstance) => {
    const { type } = pane
    // "YouTube closed" says which of three web panels it was.
    const website = webTabName(pane)
    if (website) return website
    const definition = registryRef.current.getDefinition(type)
    return definition
      ? i18n.t(definition.labelKey, {
          defaultValue: localizedText(definition.label) ?? type,
        })
      : type
  }, [])

  // Every close can be taken back, whoever closed it: the cross, the menu or
  // the assistant.
  const sayPaneClosed = useCallback(
    (paneId: string, before: TerminalLayout) => {
      const pane = findPane(before, paneId)?.pane
      if (!pane) return
      say(
        {
          icon: Undo2,
          color: 'var(--field-cyan)',
          title: i18n.t('messages.paneClosed', { pane: nameOf(pane) }),
          ms: MESSAGE_UNDO_MS,
          actions: [
            {
              label: i18n.t('messages.undo'),
              drains: true,
              onPress: () =>
                rawDispatch({ type: 'RESTORE_PANE', paneId, before }),
            },
          ],
        },
        `pane-closed-${paneId}`,
      )
    },
    [nameOf],
  )

  const dispatch = useCallback(
    (action: LayoutAction) => {
      if (action.type === 'SET_ACTIVE_TAB') {
        const cell = layoutRef.current.columns
          .flatMap((c) => c.cells)
          .find((c) => c.id === action.cellId)
        const pane = cell?.panes[action.tabIndex]
        if (pane && cell.activeTabIndex !== action.tabIndex) {
          track('panel_focused', { pane_type: pane.type })
        }
      } else if (
        action.type === 'ADD_PANE' ||
        action.type === 'ADD_PANE_NEW_COLUMN'
      ) {
        track('panel_added', { pane_type: action.paneType })
        const before = layoutRef.current
        const overrides =
          action.paneType === CHART
            ? secondChartStart(before, timeframeInUse(), action.overrides)
            : action.overrides
        const id = action.paneId ?? layoutId()
        rawDispatch({ ...action, overrides, paneId: id })
        // By hand. The assistant has said what it is of, or asks itself.
        if (action.type === 'ADD_PANE') {
          askWhatItIsOf({ id, type: action.paneType, overrides }, before)
        }
        return
      } else if (
        (action.type === 'SET_PANE_OVERRIDE' ||
          action.type === 'CLEAR_PANE_OVERRIDE') &&
        action.slot === PAIR_SLOT &&
        !workspaceRef.current.id
      ) {
        // On and off the page's own stream, which has the timeframe in it: the
        // chart keeps the interval it is on, and two never share the stream.
        const before = layoutRef.current
        const pane = findPane(before, action.paneId)?.pane
        if (
          pane?.type === CHART &&
          !hasOwnTimeframe(pane) &&
          (action.type === 'SET_PANE_OVERRIDE'
            ? !pane.overrides?.[PAIR_SLOT]
            : pageStreamTaken(before, pane.id))
        ) {
          rawDispatch({
            type: 'SET_PANE_OVERRIDE',
            paneId: pane.id,
            slot: TIMEFRAME_SLOT,
            value: timeframeInUse(),
          })
        }
      } else if (action.type === 'REMOVE_PANE') {
        track('panel_removed')
        sayPaneClosed(action.paneId, layoutRef.current)
      }
      rawDispatch(action)
    },
    [sayPaneClosed],
  )

  // Workspace & panel observability: which surface is open, what it's
  // composed of, and how long each pane type is actually on screen. All
  // consent-gated no-ops via track(); dwell/snapshot logic lives in
  // analytics-panels.ts.
  const workspaceKind = workspaceAnalyticsKind(workspace.storageKey)

  useEffect(() => {
    track('workspace_opened', { workspace: workspaceKind })
  }, [workspaceKind])

  useEffect(() => {
    reportVisiblePanes(workspaceKind, visiblePaneTypes(layout))
    reportLayoutSnapshot(workspaceKind, layout)
  }, [layout, workspaceKind])

  // Stop the dwell clock when this layout leaves the screen.
  useEffect(() => {
    return () => reportVisiblePanes(workspaceKind, [])
  }, [workspaceKind])

  const movePanes = useCallback(
    ({ panes, lead, target, ids, fresh = false }: PanelMove) => {
      const before = layoutRef.current
      const paneIds = panes.map((pane) => pane.id)
      const action: LayoutAction = fresh
        ? { type: 'PLACE_PANE', pane: panes[0], target, ids }
        : { type: 'MOVE_PANES', paneIds, lead, target, ids }
      const after = layoutReducer(
        before,
        action,
        registryRef.current.getDefinitions(),
        workspaceRef.current,
      )
      // Let go in the very place it was picked up from.
      if (sameBoard(before, after)) return
      rawDispatch(action)

      const kind = MOVE_KIND[target.zone]
      const pane = panes.find((entry) => entry.id === lead) ?? panes[0]
      if (fresh) track('panel_added', { pane_type: pane.type })
      else track('panel_moved', { pane_type: pane.type, move: kind })

      const from = findPane(before, lead)?.cell
      const words = fresh
        ? 'messages.paneAdded'
        : panes.length > 1
          ? 'messages.panesMoved'
          : kind !== 'tab' && from && from.panes.length > 1
            ? 'messages.paneOnItsOwn'
            : 'messages.paneMoved'
      say(
        {
          icon: MOVE_ICON[kind],
          color: MOVE_COLOR[kind],
          title: i18n.t(words, { pane: nameOf(pane) }),
          ms: MESSAGE_UNDO_MS,
          actions: [
            {
              label: i18n.t('messages.undo'),
              drains: true,
              onPress: () =>
                rawDispatch({ type: 'UNDO_MOVE', paneIds, before, after }),
            },
          ],
        },
        MOVED_MESSAGE,
      )
      if (fresh) askWhatItIsOf(pane, before)
    },
    [nameOf],
  )

  const applyBoard = useCallback<LayoutContextValue['applyBoard']>(
    (next, preset) => {
      const before = layoutRef.current
      if (preset) {
        track('preset_applied', {
          preset: preset.id,
          workspace: workspaceKind,
        })
      }
      const after = structuredClone(next)
      if (sameBoard(before, normalizeLayout(after))) return
      rawDispatch({ type: 'APPLY_PRESET', layout: after })
      say(
        {
          icon: LayoutTemplate,
          color: 'var(--field-cyan)',
          title: preset
            ? i18n.t('messages.boardOpened', { board: preset.name })
            : i18n.t('messages.boardChanged'),
          ms: MESSAGE_UNDO_MS,
          actions: [
            {
              label: i18n.t('messages.undo'),
              drains: true,
              onPress: () => {
                if (preset) {
                  track('preset_undone', {
                    preset: preset.id,
                    workspace: workspaceKind,
                  })
                }
                rawDispatch({ type: 'APPLY_PRESET', layout: before })
              },
            },
          ],
        },
        MOVED_MESSAGE,
      )
    },
    [workspaceKind],
  )

  const board = useRef<BoardDoor | null>(null)
  const addPane = useCallback<LayoutContextValue['addPane']>(
    (type, { at, dragged = false, overrides } = {}) => {
      const defs = registryRef.current.getDefinitions()
      const now = layoutRef.current
      if (!canAddPane(type, defs, workspaceRef.current, now)) return
      const pane = createPaneInstance(
        type,
        defs,
        workspaceRef.current,
        now,
        type === CHART
          ? secondChartStart(now, timeframeInUse(), overrides)
          : overrides,
      )
      board.current?.take(pane, at ?? null, !dragged)
    },
    [],
  )

  // The same board, arranged on another device. Before the save below, which
  // would otherwise put the one from before the account answered over it.
  useEffect(() => {
    const show = (next: TerminalLayout) => {
      if (isSameArrangement(layoutRef.current, next)) return
      rawDispatch({ type: 'APPLY_PRESET', layout: next })
    }
    // It may have arrived while this one was being drawn.
    show(loadLayout(workspaceRef.current))
    // A first board is saved at once. The save below waits for a moment, and
    // would take what somebody changes in it for the board they started with.
    saveFirstLayout(normalizeLayout(layoutRef.current), workspace.storageKey)
    return onHydrate((key, value, source) => {
      if (source !== 'account') return
      if (`pairlens:${key}` !== workspace.storageKey) return
      if (isValidLayout(value)) show(value)
    })
  }, [workspace.storageKey])

  // Persist layout changes
  useEffect(() => {
    saveLayoutDebounced(normalizeLayout(layout), workspace.storageKey)
  }, [layout, workspace.storageKey])

  // Consume pane-add requests coming from the omni search palette.
  const requestedPaneType = usePaneAddRequestStore((s) => s.requestedPaneType)
  useEffect(() => {
    if (!requestedPaneType) return
    if (registry.getDefinitions()[requestedPaneType]) addPane(requestedPaneType)
    usePaneAddRequestStore.getState().clear()
  }, [requestedPaneType, registry, addPane])

  const contextValue = useMemo(
    () => ({ layout, dispatch, applyBoard, movePanes, addPane, board }),
    [layout, dispatch, applyBoard, movePanes, addPane],
  )

  return (
    <LayoutContext value={contextValue}>
      {/* Publishes add_pane / remove_pane to the assistant. Inside the
          provider so the actions withdraw when the board unmounts. */}
      <LayoutAssistantSurface />
      <WebPanesOfBoard />
      {children}
    </LayoutContext>
  )
}

export function useLayout(): LayoutContextValue {
  const ctx = useContext(LayoutContext)
  if (!ctx) throw new Error('useLayout must be used within a LayoutProvider')
  return ctx
}
