// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The Workflows page: the plans you have, the canvas, and the open plan drawn
 * on the price.
 *
 * What the assistant writes here lands as uncommitted changes on the canvas,
 * so the bar under it stays the one thing that makes a workflow real.
 *
 * Which workflow is open lives in the URL (`?workflow=<id>`), not only in the
 * store: it makes a selection linkable, walkable with the back button, and
 * legible to the assistant.
 */
import { useNavigate } from '@tanstack/react-router'
import { ReactFlowProvider } from '@xyflow/react'
import { ChartCandlestick } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  findCycleEdgeIds,
  validateWorkflow,
} from '@pairlens/workflow-engine/validator'

import { PlanProvider } from './plan-context'
import { WorkflowList } from './workflow-list'
import { WorkflowPlan } from './workflow-plan'
import { WorkflowsAssistantSurface } from './workflows-assistant-surface'
import { WorkflowsEmptyState } from './workflows-empty-state'
import type { CSSProperties } from 'react'
import type { WorkflowDSL } from '@pairlens/workflow-engine/types'
import type { FlowRules } from '@/components/flow/flow-editor'
import type { PaletteItem } from '@/components/flow/flow-palette'
import { UnsavedDialog } from '@/components/builders/item-dialogs'
import { PAGE_COLUMN_FLUSH, PAGE_GROUND } from '@/components/chrome/page-chrome'
import { FlowCanvas } from '@/components/flow/flow-canvas'
import { FlowCommitBar } from '@/components/flow/flow-commit-bar'
import { FlowEditorProvider } from '@/components/flow/flow-editor'
import { flowIssues } from '@/components/flow/flow-issues'
import { useSearchSelection } from '@/hooks/use-search-selection'
import { useMarketData } from '@/lib/market-data-provider'
import { ABOUT, toast } from '@/lib/messages'
import { stepCompatRequires, stepTypeLabel } from '@/lib/registry-labels'
import { stepLook } from '@/lib/steps/step-look'
import { openingOrder, stepHome } from '@/lib/workflows/step-home'
import { stepSummary } from '@/lib/workflows/step-text'
import { runsOn } from '@/lib/workflows/venue-refusal'
import { useWorkflowStepRegistry } from '@/lib/workflows/workflow-step-registry'
import { useWorkflowRunStore } from '@/stores/workflow-run-store'
import { useWorkflowStore } from '@/stores/workflow-store'

export function WorkflowBuilder({
  workflowId = null,
}: {
  /** The workflow the URL is naming, already validated by the route. */
  workflowId?: string | null
} = {}) {
  const load = useWorkflowStore((s) => s.load)
  const loaded = useWorkflowStore((s) => s.loaded)
  const workflows = useWorkflowStore((s) => s.workflows)
  const activeWorkflowId = useWorkflowStore((s) => s.activeWorkflowId)
  const draftId = useWorkflowStore((s) => s.draft?.workflowId)
  const runs = useWorkflowRunStore((s) => s.runs.length)
  const loadRuns = useWorkflowRunStore((s) => s.load)
  const navigate = useNavigate()
  /** What to do once the changes nobody saved are dealt with. */
  const [waiting, setWaiting] = useState<{ then: () => void } | null>(null)

  useEffect(() => {
    load()
    loadRuns()
  }, [load, loadRuns])

  const write = useCallback(
    (id: string | null, { replace }: { replace: boolean }) => {
      void navigate({
        to: '/workflows',
        search: id ? { workflow: id } : {},
        replace,
      })
    },
    [navigate],
  )

  const leave = useCallback((then: () => void) => {
    if (useWorkflowStore.getState().hasPendingChanges()) setWaiting({ then })
    else then()
  }, [])

  // From the list, from a link and from the back button alike. Opening means
  // selecting it AND putting it on the canvas. The one that is open already is
  // left alone, because `startEditing` starts from the saved copy: its edits
  // would be gone. A workflow that has since been deleted selects nothing, and
  // the hook then strips the dead id from the address.
  const select = useCallback(
    (id: string) => {
      const store = useWorkflowStore.getState()
      if (!store.workflows.some((w) => w.id === id)) return false
      if (store.draft?.workflowId === id) store.selectWorkflow(id)
      else leave(() => useWorkflowStore.getState().startEditing(id))
      return true
    },
    [leave],
  )

  useSearchSelection({
    param: workflowId,
    selected: activeWorkflowId,
    select,
    write,
    // Before the store has loaded, every id looks deleted.
    ready: loaded,
  })

  // Something is always open: with a list and an empty canvas, the first
  // thing anyone does is press the first name.
  const first = workflows.at(0)?.id
  const known = workflows.some((w) => w.id === activeWorkflowId)
  useEffect(() => {
    if (loaded && first && !known && !workflowId) select(first)
  }, [loaded, first, known, workflowId, select])

  const active = workflows.find((w) => w.id === activeWorkflowId) ?? null
  // "No workflows" is a guess until the store has loaded, and pitching the
  // page to someone who already uses it is worse than an empty frame. Runs
  // outlive the workflow they came from, so their list stays reachable.
  const empty = loaded && workflows.length === 0

  return (
    <div
      className={cn(PAGE_GROUND, '@container/flow relative')}
      style={{ '--section': 'var(--section-workflows)' } as CSSProperties}
    >
      <WorkflowsAssistantSurface workflow={active} count={workflows.length} />
      {empty && runs === 0 ? null : (
        <WorkflowList
          selectedId={activeWorkflowId}
          onSelect={select}
          leave={leave}
        />
      )}
      {empty ? (
        <WorkflowsEmptyState />
      ) : active && draftId === active.id ? (
        <OpenWorkflow key={active.id} />
      ) : (
        <div className={cn(PAGE_COLUMN_FLUSH, 'min-w-0 flex-1')} />
      )}
      {waiting ? (
        <Unsaved
          onLeave={() => {
            setWaiting(null)
            waiting.then()
          }}
          onStay={() => {
            setWaiting(null)
            // A link or the back button already changed the address.
            if (workflowId !== activeWorkflowId)
              write(activeWorkflowId, { replace: true })
          }}
        />
      ) : null}
    </div>
  )
}

function useDraftErrors() {
  const { t } = useTranslation()
  const draft = useWorkflowStore((s) => s.draft)
  return useMemo(() => {
    if (!draft) return []
    const workflow: WorkflowDSL = {
      ...draft.baseSnapshot,
      steps: draft.currentSteps,
      edges: draft.currentEdges,
    }
    return flowIssues(t, validateWorkflow(workflow).errors)
  }, [draft, t])
}

function Unsaved({
  onLeave,
  onStay,
}: {
  onLeave: () => void
  onStay: () => void
}) {
  const { t } = useTranslation()
  const name = useWorkflowStore((s) => s.draft?.baseSnapshot.name)
  const commitDraft = useWorkflowStore((s) => s.commitDraft)
  const discardDraft = useWorkflowStore((s) => s.discardDraft)
  const issues = useDraftErrors()
  return (
    <UnsavedDialog
      name={name ?? ''}
      canCommit={issues.length === 0}
      onStay={onStay}
      onDiscard={() => {
        discardDraft()
        onLeave()
      }}
      onCommit={() => {
        commitDraft()
        toast.success(t('workflows.commitBar.saveSuccess'), ABOUT.workflows)
        onLeave()
      }}
    />
  )
}

/**
 * The order that opens the trade. The ticket brings a side and an amount and
 * places nothing by itself, so the first market order of a plan is this one.
 */
const ENTRY = { side: 'inherit', sizeMode: 'percent', size: 100 }

/** What a new step is set to, where the engine's own default says nothing. */
const START: Partial<Record<string, Record<string, unknown>>> = {
  'market-order': { side: 'opposite', sizeMode: 'percent', size: 100 },
  'limit-order': {
    side: 'inherit',
    sizeMode: 'percent',
    size: 50,
    priceMode: 'offset-percent',
    priceValue: -1,
  },
  condition: { conditionType: 'percent-change', value: -1 },
  wait: { duration: 15, unit: 'minutes' },
}

const KINDS = ['entry', 'order', 'exit', 'logic', 'custom']

function OpenWorkflow() {
  const { t } = useTranslation()
  const registry = useWorkflowStepRegistry()
  const { availableMarkets } = useMarketData()
  const draft = useWorkflowStore((s) => s.draft)
  const store = useWorkflowStore.getState()
  const [planOpen, setPlanOpen] = useState(false)
  const issues = useDraftErrors()

  const rules = useMemo<FlowRules>(
    () => ({
      scope: 'workflows',
      define: (type) => registry.getDefinition(type),
      isRoot: (step) => step.type === 'trigger',
      isFixed: (step) => step.type === 'trigger',
      startData: (type) => {
        if (type === 'market-order' && !openingOrder(readDraft()?.steps ?? []))
          return { ...ENTRY }
        return START[type] ? { ...START[type] } : undefined
      },
      home: (type, from) =>
        stepHome(
          { type, category: registry.getDefinition(type)?.category ?? '' },
          readDraft()?.steps ?? [],
          from,
        ),
    }),
    [registry],
  )

  const definitions = registry.getAllDefinitions()
  const palette = definitions
    .filter((definition) => definition.type !== 'trigger')
    .sort((a, b) => KINDS.indexOf(a.category) - KINDS.indexOf(b.category))
    .map((definition): PaletteItem => {
      const { type, compat } = definition
      const look = stepLook(type, definition)
      const without = compat
        ? availableMarkets.filter((market) => !runsOn(type, market))
        : []
      return {
        type,
        label: stepTypeLabel(t, 'workflows', definition),
        icon: registry.getIconComponent(type) ?? look.icon,
        tone: look.tone,
        note: compat ? (
          <>
            <p className="opacity-80">
              {t('workflows.palette.requires', {
                requirement: stepCompatRequires(
                  t,
                  'workflows',
                  type,
                  compat.requires,
                ),
              })}
            </p>
            {without.length > 0 ? (
              <p className="opacity-80">
                {t('workflows.palette.notAvailableOn', {
                  markets: without.map((one) => one.displayName).join(', '),
                })}
              </p>
            ) : null}
          </>
        ) : undefined,
      }
    })

  if (!draft) return null
  const { currentSteps: steps, currentEdges: edges, baseSnapshot } = draft
  const commit = () => {
    store.commitDraft()
    toast.success(t('workflows.commitBar.saveSuccess'), ABOUT.workflows)
  }

  return (
    <PlanProvider>
      <ReactFlowProvider>
        <FlowEditorProvider
          id={draft.workflowId}
          graph={{ steps, edges }}
          saved={baseSnapshot}
          store={store}
          read={readDraft}
          rules={rules}
        >
          <section
            aria-label={baseSnapshot.name}
            className={cn(PAGE_COLUMN_FLUSH, 'min-w-0 flex-1')}
          >
            <FlowCanvas
              nodeTypes={registry.getReactFlowStepTypes()}
              palette={palette}
              circles={findCycleEdgeIds(steps, edges)}
            />
            <FlowCommitBar
              issues={issues}
              describe={(step) => stepSummary(t, step)}
              onCommit={commit}
            >
              <Button
                variant="ghost"
                size="lg"
                aria-expanded={planOpen}
                className="@min-[1080px]/flow:hidden"
                onClick={() => setPlanOpen((open) => !open)}
              >
                <ChartCandlestick />
                {t('workflows.plan.show')}
              </Button>
            </FlowCommitBar>
          </section>
          <WorkflowPlan
            className={cn(
              PAGE_COLUMN_FLUSH,
              'w-[336px] shrink-0 @min-[1080px]/flow:flex @min-[1900px]/flow:w-[460px]',
              // No room next to the canvas: over it, above its bottom bar.
              planOpen
                ? '@max-[1080px]/flow:absolute @max-[1080px]/flow:h-auto @max-[1080px]/flow:top-0 @max-[1080px]/flow:right-2.5 @max-[1080px]/flow:bottom-[66px] @max-[1080px]/flow:z-20 @max-[1080px]/flow:bg-float'
                : '@max-[1080px]/flow:hidden',
            )}
          />
        </FlowEditorProvider>
      </ReactFlowProvider>
    </PlanProvider>
  )
}

/** The draft as it is this instant. */
function readDraft() {
  const { draft } = useWorkflowStore.getState()
  return draft && { steps: draft.currentSteps, edges: draft.currentEdges }
}
