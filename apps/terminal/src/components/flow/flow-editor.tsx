// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Editing a flow, for workflows and for notification rules alike.
 *
 * The draft in the store is the one graph there is. The canvas, the numbers in
 * the steps, the plan beside them and the assistant all change it, and all of
 * it goes through here, so every change can be undone wherever it came from.
 *
 * A change calls `remember()` before it writes. A drag calls it once, when it
 * starts, so forty values under the hand are one thing to undo.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import type { ReactNode } from 'react'
import type { GraphEdge, GraphStep } from '@/lib/assistant/graph-apply'
import type { Box, Spot } from '@/lib/steps/graph-place'
import type { StepScope } from '@/lib/registry-labels'
import { layoutGraph, onExternalGraphWrite } from '@/lib/assistant/graph-apply'
import {
  ROW_GAP,
  STEP_HEIGHT,
  STEP_WIDTH,
  placeBelow,
  stepHeight,
} from '@/lib/steps/graph-place'

export type FlowGraph = { steps: Array<GraphStep>; edges: Array<GraphEdge> }

/** The slice of a builder's store that changes the open draft. */
export type FlowStore = {
  addStep: (step: GraphStep) => void
  removeStep: (stepId: string) => void
  updateStepPosition: (stepId: string, position: Spot) => void
  updateStepData: (stepId: string, data: Record<string, unknown>) => void
  addEdge: (edge: GraphEdge) => void
  removeEdge: (edgeId: string) => void
  replaceGraph: (steps: Array<GraphStep>, edges: Array<GraphEdge>) => void
}

/** What the canvas has to know about a step type. */
export type FlowStepType = {
  type: string
  label: string
  category: string
  icon?: string
  handles: { inputs: Array<{ id: string }>; outputs: Array<{ id: string }> }
  defaultData: () => Record<string, unknown>
}

export type FlowRules = {
  scope: StepScope
  define: (type: string) => FlowStepType | undefined
  /** The steps the flow starts from. */
  isRoot: (step: GraphStep) => boolean
  /** Cannot be taken away: a workflow's order. */
  isFixed: (step: GraphStep) => boolean
  /** What a new step is set to, when it should be more than its defaults. */
  startData?: (type: string) => Record<string, unknown> | undefined
  /**
   * The step to put a new one under, given the selected one. Nothing means
   * under what starts the flow.
   */
  home?: (type: string, from: string | null) => string | null
}

/** What only the canvas knows, and only it can do. */
export type FlowStage = {
  /** Where each step is, as large as it was drawn. */
  boxes: () => Array<Box>
  /** Brings every step into view, if one is not. */
  show: () => void
}

type FlowActions = {
  rules: FlowRules
  /** Call right before a change that `undo` should take back. */
  remember: () => void
  /** Writes without remembering: for each step of a drag. */
  write: (stepId: string, data: Record<string, unknown>) => void
  /** One change to a step's settings. */
  change: (stepId: string, data: Record<string, unknown>) => void
  move: (spots: Map<string, Spot>) => void
  /**
   * Puts a step under another one and into view, whoever asks: the palette, or
   * the plan beside the canvas.
   */
  add: (
    type: string,
    options?: { at?: Spot; from?: string | null },
  ) => string | null
  /**
   * Puts a step between another one and what it leads to. Everything further
   * down moves by one row, so an arrangement made by hand stays as it was.
   */
  insert: (
    type: string,
    options: {
      after: string
      /** Which of the steps it leads to now hang off the new one. */
      before: (stepId: string) => boolean
      data?: Record<string, unknown>
    },
  ) => string | null
  /** The canvas on screen. Answers how to let go of it. */
  attach: (stage: FlowStage) => () => void
  remove: (stepIds: Array<string>, edgeIds: Array<string>) => void
  connect: (edge: {
    source: string
    sourceHandle?: string | null
    target: string
  }) => void
  undo: () => void
  redo: () => void
  /** Back to what is saved. Can be undone like anything else. */
  reset: () => void
  tidy: () => void
  select: (ids: Iterable<string>) => void
}

type FlowState = FlowGraph & {
  id: string
  saved: FlowGraph
  selected: ReadonlySet<string>
  canUndo: boolean
  canRedo: boolean
}

const ActionsContext = createContext<FlowActions | null>(null)
const StateContext = createContext<FlowState | null>(null)

export function useFlowActions(): FlowActions {
  const actions = useContext(ActionsContext)
  if (!actions) throw new Error('useFlowActions needs a FlowEditorProvider')
  return actions
}

export function useFlowState(): FlowState {
  const state = useContext(StateContext)
  if (!state) throw new Error('useFlowState needs a FlowEditorProvider')
  return state
}

const MOST = 100
const same = (a: FlowGraph, b: FlowGraph) =>
  (a.steps === b.steps && a.edges === b.edges) ||
  JSON.stringify([a.steps, a.edges]) === JSON.stringify([b.steps, b.edges])

let made = 0
const freshId = (type: string) => {
  made += 1
  return `${type}-${Date.now().toString(36)}${made}`
}

export function FlowEditorProvider({
  id,
  graph,
  saved,
  store,
  read,
  rules,
  children,
}: {
  /** The open flow. Mount one provider per flow (`key`). */
  id: string
  graph: FlowGraph
  saved: FlowGraph
  store: FlowStore
  /** The draft as it is this instant, not as it was at the last render. */
  read: () => FlowGraph | null
  rules: FlowRules
  children: ReactNode
}) {
  const past = useRef<Array<FlowGraph>>([])
  const future = useRef<Array<FlowGraph>>([])
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [, redraw] = useState(0)
  const stage = useRef<FlowStage | null>(null)

  const live = useRef({ store, read, rules, saved })
  live.current = { store, read, rules, saved }

  const remember = useCallback(() => {
    const now = live.current.read()
    if (!now) return
    const last = past.current.at(-1)
    if (last && same(last, now)) return
    past.current = [...past.current.slice(1 - MOST), now]
    future.current = []
    redraw((count) => count + 1)
  }, [])

  // The assistant writes into the same draft. Its work is one thing to undo.
  useEffect(() => onExternalGraphWrite(remember), [remember])

  const actions = useMemo<FlowActions>(() => {
    const put = (next: FlowGraph) =>
      live.current.store.replaceGraph(next.steps, next.edges)

    /** Steps back (or forward) to the first graph that is a different one. */
    const travel = (from: typeof past, to: typeof past) => {
      const now = live.current.read()
      if (!now) return
      let next = from.current.at(-1)
      from.current = from.current.slice(0, -1)
      while (next && same(next, now)) {
        next = from.current.at(-1)
        from.current = from.current.slice(0, -1)
      }
      if (next) {
        to.current = [...to.current, now]
        put(next)
      }
      redraw((count) => count + 1)
    }

    const editor: FlowActions = {
      rules: {
        scope: live.current.rules.scope,
        define: (type) => live.current.rules.define(type),
        isRoot: (step) => live.current.rules.isRoot(step),
        isFixed: (step) => live.current.rules.isFixed(step),
        startData: (type) => live.current.rules.startData?.(type),
        home: (type, from) =>
          live.current.rules.home ? live.current.rules.home(type, from) : from,
      },
      remember,
      write: (stepId, data) => live.current.store.updateStepData(stepId, data),
      change(stepId, data) {
        remember()
        live.current.store.updateStepData(stepId, data)
      },
      move(spots) {
        if (spots.size === 0) return
        remember()
        for (const [stepId, spot] of spots)
          live.current.store.updateStepPosition(stepId, spot)
      },
      attach(canvas) {
        stage.current = canvas
        return () => {
          if (stage.current === canvas) stage.current = null
        }
      },
      add(type, { at, from = null } = {}) {
        const now = live.current.read()
        const { rules: rule, store: draft } = live.current
        const definition = rule.define(type)
        if (!now || !definition) return null

        const takesInput = definition.handles.inputs.length > 0
        const leads = (step: GraphStep | undefined) =>
          step && (rule.define(step.type)?.handles.outputs.length ?? 0) > 0
            ? step
            : undefined
        // Under the selected step, else under what starts the flow.
        const home = rule.home ? rule.home(type, from) : from
        const source = takesInput
          ? (leads(now.steps.find((step) => step.id === home)) ??
            leads(now.steps.find((step) => rule.isRoot(step))))
          : undefined

        const boxes = stage.current?.boxes() ?? []
        const box = (step: GraphStep): Box =>
          boxes.find((one) => one.id === step.id) ?? {
            id: step.id,
            ...step.position,
            width: STEP_WIDTH,
            height: STEP_HEIGHT,
          }
        const under = new Set(
          now.edges
            .filter((edge) => edge.source === source?.id)
            .map((edge) => edge.target),
        )
        const lowest = Math.max(
          0,
          ...now.steps.map((step) => box(step).y + box(step).height),
        )
        const placed = at
          ? { spot: at, moved: new Map<string, Spot>() }
          : source
            ? placeBelow({
                source: box(source),
                children: now.steps.filter((s) => under.has(s.id)).map(box),
                others: now.steps
                  .filter((s) => !under.has(s.id) && s.id !== source.id)
                  .map(box),
              })
            : {
                spot: {
                  x: now.steps.length > 0 ? box(now.steps[0]).x : 0,
                  y: now.steps.length > 0 ? lowest + STEP_GAP_LOOSE : 0,
                },
                moved: new Map<string, Spot>(),
              }

        remember()
        for (const [stepId, spot] of placed.moved)
          draft.updateStepPosition(stepId, spot)
        const stepId = freshId(type)
        draft.addStep({
          id: stepId,
          type,
          position: placed.spot,
          data: rule.startData?.(type) ?? definition.defaultData(),
        })
        if (source) {
          // The first way out that leads nowhere yet: "yes", then "no".
          const outputs = rule.define(source.type)?.handles.outputs ?? []
          const used = new Set(
            now.edges
              .filter((edge) => edge.source === source.id)
              .map((edge) => edge.sourceHandle ?? ''),
          )
          const free =
            outputs.find((output) => !used.has(output.id)) ?? outputs[0]
          draft.addEdge({
            id: freshId('edge'),
            source: source.id,
            target: stepId,
            ...(outputs.length > 1 ? { sourceHandle: free.id } : {}),
          })
        }
        setSelected(new Set([stepId]))
        stage.current?.show()
        return stepId
      },
      insert(type, { after, before, data }) {
        const now = live.current.read()
        const definition = live.current.rules.define(type)
        const above = now?.steps.find((step) => step.id === after)
        if (!now || !definition || !above) return null
        const down = new Set([after])
        for (const id of down)
          for (const edge of now.edges)
            if (edge.source === id) down.add(edge.target)
        const box = stage.current?.boxes().find((one) => one.id === after)
        const width = box?.width ?? STEP_WIDTH
        const spot = {
          x: Math.round(above.position.x + (width - STEP_WIDTH) / 2),
          y:
            above.position.y +
            (box?.height ?? stepHeight(above.type)) +
            ROW_GAP,
        }
        const row = stepHeight(type) + ROW_GAP

        remember()
        const stepId = freshId(type)
        put({
          steps: [
            ...now.steps.map((step) =>
              step.id !== after && down.has(step.id)
                ? {
                    ...step,
                    position: { ...step.position, y: step.position.y + row },
                  }
                : step,
            ),
            {
              id: stepId,
              type,
              position: spot,
              data: data ?? definition.defaultData(),
            },
          ],
          edges: [
            ...now.edges.map((edge) => {
              if (edge.source !== after || !before(edge.target)) return edge
              const { sourceHandle: _, ...rest } = edge
              return { ...rest, source: stepId }
            }),
            { id: freshId('edge'), source: after, target: stepId },
          ],
        })
        setSelected(new Set([stepId]))
        stage.current?.show()
        return stepId
      },
      remove(stepIds, edgeIds) {
        const now = live.current.read()
        if (!now) return
        const steps = now.steps.filter(
          (step) =>
            stepIds.includes(step.id) && !live.current.rules.isFixed(step),
        )
        if (steps.length === 0 && edgeIds.length === 0) return
        remember()
        for (const edgeId of edgeIds) live.current.store.removeEdge(edgeId)
        for (const step of steps) live.current.store.removeStep(step.id)
        setSelected(new Set())
      },
      connect({ source, sourceHandle, target }) {
        if (source === target) return
        remember()
        live.current.store.addEdge({
          id: freshId('edge'),
          source,
          target,
          ...(sourceHandle ? { sourceHandle } : {}),
        })
      },
      undo: () => travel(past, future),
      redo: () => travel(future, past),
      reset() {
        remember()
        put(structuredClone(live.current.saved))
      },
      tidy() {
        const now = live.current.read()
        if (!now) return
        editor.move(layoutGraph(now.steps, now.edges))
      },
      select: (ids) => setSelected(new Set(ids)),
    }
    return editor
  }, [remember])

  const different = (list: Array<FlowGraph>) =>
    list.length > 1 || (list.length === 1 && !same(list[0], graph))
  const state: FlowState = {
    ...graph,
    id,
    saved,
    selected,
    canUndo: different(past.current),
    canRedo: different(future.current),
  }

  return (
    <ActionsContext.Provider value={actions}>
      <StateContext.Provider value={state}>{children}</StateContext.Provider>
    </ActionsContext.Provider>
  )
}

/** Between a step that hangs from nothing and the rest of the flow. */
const STEP_GAP_LOOSE = 44
