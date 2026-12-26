// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Workflow Executor ─────────────────────────────────────────────────
//
// Event-driven DAG executor with join semantics. A step fires as soon as
// ALL of its parent edges have resolved — it never waits for unrelated
// steps. This means a long `wait` step in one branch does not delay
// sibling branches (the old wave-based executor stalled the whole level
// on the slowest step).
//
// Cycles are prevented by the validator (Kahn's algorithm) before
// execution. The executor itself uses in-degree tracking to determine
// when a step is ready to fire.
//
// Execution logic for each step type lives on the step definition
// itself (WorkflowStepTypeDefinition.execute). The executor dispatches
// generically — it has no knowledge of specific step types.

import { getStepType } from './step-registry'
import type { StepExecuteContext } from './step-registry'
import type {
  OrderExecutor,
  OrderResult,
  OrderSide,
  StepExecutionResult,
  WorkflowDSL,
  WorkflowEdgeDSL,
  WorkflowExecutionContext,
  WorkflowExecutionResult,
} from './types'

// ── Internal Execution State ─────────────────────────────────────────

type StepState = {
  stepId: string
  stepType: string
  result: StepExecutionResult | null
  /** Amount available to this step (propagated from parent) */
  effectiveSize: string
  /** Which currency the effectiveSize is denominated in */
  tgtCcy: 'base_ccy' | 'quote_ccy'
  /** Entry price used for TP/SL % calculations */
  entryPrice: number
  /** Side of the order that opened the trade on the way here, if any has */
  openedSide?: OrderSide
  /** Number of parent edges that haven't resolved yet (completed, failed, or skipped) */
  pendingParents: number
  /** Whether at least one parent completed on a live (non-skipped) path */
  hasLiveParent: boolean
  /** Whether this step was skipped (all parent paths skipped/failed) */
  skipped: boolean
}

type Edges = {
  inEdges: Map<string, Array<WorkflowEdgeDSL>>
  outEdges: Map<string, Array<WorkflowEdgeDSL>>
}

/**
 * Every exit of the trade that `stepId` closes: the ones beside it and the
 * ones after it, as long as only exits and splits lie in between. After a
 * wait, a condition or another order, an exit is a decision for later. A step
 * where paths meet starts a trade of its own, because it may never run.
 */
function exitsOfTheSameTrade(
  stepId: string,
  typeOf: (stepId: string) => string | undefined,
  { inEdges, outEdges }: Edges,
): Array<string> {
  const isExit = (id: string) =>
    getStepType(typeOf(id) ?? '')?.exit !== undefined
  const passes = (id: string) => isExit(id) || typeOf(id) === 'split'
  const onlyParent = (id: string) => {
    const edges = inEdges.get(id) ?? []
    return edges.length === 1 ? edges[0] : undefined
  }

  /** The exits and splits right after these edges, reached no other way. */
  const next = (edges: Array<WorkflowEdgeDSL> = []) =>
    edges
      .map((edge) => edge.target)
      .filter((id) => onlyParent(id) && passes(id))

  let first = stepId
  let from = onlyParent(first)
  while (from && passes(from.source)) {
    first = from.source
    from = onlyParent(first)
  }
  const failed = from?.sourceHandle === 'fail'
  const queue = from
    ? next(
        outEdges
          .get(from.source)
          ?.filter((edge) => (edge.sourceHandle === 'fail') === failed),
      )
    : [first]

  // The list grows while it is read: what follows an exit is looked at too.
  for (const id of queue) queue.push(...next(outEdges.get(id)))
  return queue.filter(isExit)
}

// ── Exported Helpers ─────────────────────────────────────────────────
// Used by core step execute handlers and available to third-party plugins.

export function resolveSide(
  stepSide: 'buy' | 'sell' | 'inherit' | 'opposite',
  contextSide: OrderSide,
): OrderSide {
  if (stepSide === 'inherit') return contextSide
  if (stepSide === 'opposite') return contextSide === 'buy' ? 'sell' : 'buy'
  return stepSide
}

export function resolveSize(
  mode: 'absolute' | 'percent',
  value: number,
  parentSize: string,
): string {
  if (mode === 'absolute') return String(value)
  const base = parseFloat(parentSize)
  if (!Number.isFinite(base) || base <= 0) return '0'
  return String(base * (value / 100))
}

/**
 * A size in the coin. A limit order and an exit take nothing else, while the
 * ticket takes money by default: 100 USDT read as coins is 100 SOL.
 */
export function toBaseSize(
  size: string,
  tgtCcy: 'base_ccy' | 'quote_ccy',
  price: number,
): string {
  if (tgtCcy === 'base_ccy') return size
  if (!(price > 0)) {
    throw new Error('No live price to work out the size of this order')
  }
  return (Number(size) / price).toFixed(8)
}

export function resolvePrice(
  mode: 'absolute' | 'offset-percent' | 'offset-absolute',
  value: number,
  currentPrice: number,
): number {
  switch (mode) {
    case 'absolute':
      return value
    case 'offset-percent':
      return currentPrice * (1 + value / 100)
    case 'offset-absolute':
      return currentPrice + value
  }
}

// ── Main Entry Point ─────────────────────────────────────────────────

export type WorkflowProgressCallback = (result: StepExecutionResult) => void

export type ExecuteWorkflowOptions = {
  /** Called after each step resolves (executed, skipped, or failed). */
  onStepComplete?: WorkflowProgressCallback
  /**
   * Aborting cancels pending waits and prevents new steps from starting.
   * Steps already awaiting an order placement finish naturally — an order
   * that has been sent to the exchange cannot be recalled.
   */
  signal?: AbortSignal
}

export async function executeWorkflow(
  workflow: WorkflowDSL,
  ctx: WorkflowExecutionContext,
  executor: OrderExecutor,
  options: ExecuteWorkflowOptions = {},
): Promise<WorkflowExecutionResult> {
  const { onStepComplete, signal } = options
  const results: Array<StepExecutionResult> = []

  // Build adjacency maps
  const outEdges = new Map<string, Array<WorkflowEdgeDSL>>()
  const inEdges = new Map<string, Array<WorkflowEdgeDSL>>()
  for (const edge of workflow.edges) {
    if (!outEdges.has(edge.source)) outEdges.set(edge.source, [])
    outEdges.get(edge.source)!.push(edge)
    if (!inEdges.has(edge.target)) inEdges.set(edge.target, [])
    inEdges.get(edge.target)!.push(edge)
  }

  // Initialize step states with in-degree counts
  const stepStates = new Map<string, StepState>()
  for (const step of workflow.steps) {
    const parentCount = (inEdges.get(step.id) ?? []).length
    stepStates.set(step.id, {
      stepId: step.id,
      stepType: step.type,
      result: null,
      effectiveSize: ctx.amount,
      tgtCcy: ctx.tgtCcy,
      entryPrice: 0,
      pendingParents: parentCount,
      hasLiveParent: false,
      skipped: false,
    })
  }

  // Find trigger step
  const triggerStep = workflow.steps.find((s) => s.type === 'trigger')
  if (!triggerStep) {
    return {
      workflowId: workflow.id,
      workflowName: workflow.name,
      status: 'failed',
      results: [
        {
          stepId: '',
          stepType: 'trigger',
          stepLabel: 'Trigger',
          status: 'failed',
          error: 'No trigger step found',
        },
      ],
    }
  }

  // ── Event-driven execution ──────────────────────────────────────────
  // Each parent edge resolves exactly once, as either "live" (parent
  // completed on a non-skipped path) or "skipped" (branch not taken,
  // parent failed, or parent skipped). A join child fires as soon as all
  // its parent edges have resolved and at least one is live; it is only
  // skipped once ALL of its parent edges have resolved as skipped. This
  // preserves diamond patterns where a live path and a skipped path feed
  // the same step — and lets independent branches progress at their own
  // pace.

  /** Exits whose order has already gone out together with another's. */
  const placedExits = new Map<string, Promise<OrderResult>>()

  let active = 0
  let settle!: () => void
  const allSettled = new Promise<void>((resolve) => {
    settle = resolve
  })

  const fire = (stepId: string): void => {
    active++
    void runStep(stepId).finally(() => {
      active--
      if (active === 0) settle()
    })
  }

  const resolveLiveEdge = (parent: StepState, childId: string): void => {
    const childState = stepStates.get(childId)
    if (!childState || childState.result || childState.skipped) return
    propagateState(parent, childState)
    childState.hasLiveParent = true
    childState.pendingParents--
    if (childState.pendingParents <= 0) {
      fire(childId)
    }
  }

  const resolveSkippedEdge = (childId: string, reason: string): void => {
    const childState = stepStates.get(childId)
    if (!childState || childState.result || childState.skipped) return
    childState.pendingParents--
    if (childState.pendingParents > 0) return
    if (childState.hasLiveParent || placedExits.has(childId)) {
      // Another parent already completed on a live path — fire normally. So
      // does an exit that is already at the exchange, to say so.
      fire(childId)
      return
    }
    // Every parent path resolved as skipped/failed — skip and cascade
    markStepSkipped(childState, results, reason, onStepComplete)
    for (const edge of outEdges.get(childId) ?? []) {
      resolveSkippedEdge(edge.target, reason)
    }
  }

  const resolveChildren = (stepId: string): void => {
    const state = stepStates.get(stepId)!
    if (!state.result) return

    const step = workflow.steps.find((s) => s.id === stepId)!
    const stepDef = getStepType(step.type)
    const children = outEdges.get(stepId) ?? []

    // Handle branching steps (condition-like: pass/fail routing)
    if (stepDef?.branching) {
      const passed = state.result.status === 'executed'
      for (const edge of children) {
        const isPassBranch =
          edge.sourceHandle === 'pass' || edge.sourceHandle === undefined
        const isFailBranch = edge.sourceHandle === 'fail'

        if ((passed && isFailBranch) || (!passed && isPassBranch)) {
          resolveSkippedEdge(
            edge.target,
            passed ? 'Condition passed (fail branch)' : 'Condition not met',
          )
        } else {
          resolveLiveEdge(state, edge.target)
        }
      }
    } else if (state.result.status === 'failed') {
      for (const edge of children) {
        resolveSkippedEdge(edge.target, 'Parent failed')
      }
    } else if (state.result.status === 'skipped') {
      for (const edge of children) {
        resolveSkippedEdge(edge.target, 'Parent skipped')
      }
    } else {
      for (const edge of children) {
        resolveLiveEdge(state, edge.target)
      }
    }
  }

  /**
   * Sends the exits of one trade together and hands each step its own answer.
   * They all close the same trade, so what this step knows about it holds for
   * the others, which have not run yet.
   */
  const placeTogether = (execCtx: StepExecuteContext): void => {
    const { id } = execCtx.step
    if (!executor.placeExits || placedExits.has(id)) return
    const exits = exitsOfTheSameTrade(
      id,
      (one) => stepStates.get(one)?.stepType,
      { inEdges, outEdges },
    )
    if (exits.length < 2) return
    const orders = exits.map((one) => {
      const step = workflow.steps.find((s) => s.id === one)!
      return getStepType(step.type)!.exit!({ ...execCtx, step })
    })
    const { effectiveSize, tgtCcy, entryPrice, openedSide } = execCtx
    const answers = executor.placeExits(
      orders,
      toBaseSize(effectiveSize, tgtCcy, entryPrice || execCtx.currentPrice),
    )
    exits.forEach((one, index) => {
      Object.assign(stepStates.get(one)!, {
        effectiveSize,
        tgtCcy,
        entryPrice,
        openedSide,
      })
      const answer = answers.then((all) => all[index])
      // Each step reads it when its turn comes, which can be a while.
      answer.catch(() => undefined)
      placedExits.set(one, answer)
    })
  }

  const runStep = async (stepId: string): Promise<void> => {
    const state = stepStates.get(stepId)!
    if (state.result || state.skipped) return

    const step = workflow.steps.find((s) => s.id === stepId)!
    const stepDef = getStepType(step.type)
    const label = stepDef?.label ?? step.type

    let result: StepExecutionResult
    if (signal?.aborted && !placedExits.has(stepId)) {
      result = {
        stepId: step.id,
        stepType: step.type,
        stepLabel: label,
        status: 'skipped',
        error: 'Cancelled',
      }
    } else {
      try {
        if (stepDef?.execute) {
          // Fetch a fresh price per step so conditions, orders, and
          // TP/SL placed after a wait never evaluate against stale data.
          // Steps that don't consume price (needsPrice: false) skip the
          // fetch entirely.
          const currentPrice =
            stepDef.needsPrice === false
              ? 0
              : await executor.getCurrentPrice(ctx.market, ctx.pair)
          const execCtx: StepExecuteContext = {
            step,
            ctx,
            executor,
            currentPrice,
            effectiveSize: state.effectiveSize,
            tgtCcy: state.tgtCcy,
            entryPrice: state.entryPrice,
            openedSide: state.openedSide,
            signal,
          }
          if (stepDef.exit) placeTogether(execCtx)
          const placed = placedExits.get(stepId)
          result = await stepDef.execute(
            placed
              ? {
                  ...execCtx,
                  executor: {
                    ...executor,
                    placeConditionalOrder: () => placed,
                  },
                }
              : execCtx,
          )
        } else {
          // Passthrough for steps without execute (e.g. split)
          result = {
            stepId: step.id,
            stepType: step.type,
            stepLabel: label,
            status: 'executed',
          }
        }
      } catch (err) {
        const cancelled = signal?.aborted === true && !placedExits.has(stepId)
        result = {
          stepId: step.id,
          stepType: step.type,
          stepLabel: label,
          status: cancelled ? 'skipped' : 'failed',
          error: cancelled
            ? 'Cancelled'
            : err instanceof Error
              ? err.message
              : String(err),
        }
      }
    }

    state.result = result
    results.push(result)
    onStepComplete?.(result)
    resolveChildren(stepId)
  }

  fire(triggerStep.id)
  await allSettled

  // Determine overall status
  const hasFailures = results.some((r) => r.status === 'failed')
  const hasRealExecutions = results.some(
    (r) => r.status === 'executed' && r.stepType !== 'trigger',
  )
  let status: WorkflowExecutionResult['status'] = 'completed'
  if (signal?.aborted) {
    status = 'cancelled'
  } else if (hasFailures && hasRealExecutions) {
    status = 'partial'
  } else if (hasFailures) {
    status = 'failed'
  }

  return {
    workflowId: workflow.id,
    workflowName: workflow.name,
    status,
    results,
  }
}

// ── State Propagation ────────────────────────────────────────────────

function propagateState(parent: StepState, child: StepState): void {
  const parentResult = parent.result
  if (!parentResult) return
  const { opened } = parentResult
  child.effectiveSize =
    opened?.size ?? parentResult.fillSize ?? parent.effectiveSize
  child.tgtCcy = opened?.tgtCcy ?? parent.tgtCcy
  child.entryPrice =
    opened?.price || parentResult.fillPrice || parent.entryPrice
  child.openedSide = opened?.side ?? parent.openedSide
}

// ── Skip Step ────────────────────────────────────────────────────────

function markStepSkipped(
  state: StepState,
  results: Array<StepExecutionResult>,
  reason: string,
  onStepComplete?: WorkflowProgressCallback,
): void {
  state.skipped = true
  const stepDef = getStepType(state.stepType)
  const result: StepExecutionResult = {
    stepId: state.stepId,
    stepType: state.stepType,
    stepLabel: stepDef?.label ?? state.stepType,
    status: 'skipped',
    error: reason,
  }
  state.result = result
  results.push(result)
  onStepComplete?.(result)
}
