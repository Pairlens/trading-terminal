// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The plans you have, and what they did when an order ran them. */
import { ChevronDown, FilePlus2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import { WORKFLOW_TEMPLATES, applyWorkflowTemplate } from './workflow-templates'
import type { WorkflowRunRecord } from '@/stores/workflow-run-store'
import { AssistantMark } from '@/components/assistant-dock/assistant-mark'
import { FlowRow } from '@/components/builders/flow-row'
import { NameDialog, RemoveDialog } from '@/components/builders/item-dialogs'
import { StepTile } from '@/components/builders/step-kinds'
import { HEADER_ICON } from '@/components/chrome/header-chrome'
import { PAGE_COLUMN_FLUSH } from '@/components/chrome/page-chrome'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { shortMoment } from '@/lib/format-time'
import { stepTypeLabelById } from '@/lib/registry-labels'
import { useWorkflowStepRegistry } from '@/lib/workflows/workflow-step-registry'
import { askAssistant } from '@/stores/assistant-store'
import { useWorkflowRunStore } from '@/stores/workflow-run-store'
import { useWorkflowStore } from '@/stores/workflow-store'

type Asking =
  { what: 'name' } | { what: 'rename' | 'delete'; id: string; name: string }

export function WorkflowList({
  selectedId,
  onSelect,
  leave,
}: {
  selectedId: string | null
  onSelect: (id: string) => void
  /** Runs what it is given, once nothing unsaved is in the way. */
  leave: (then: () => void) => void
}) {
  const { t } = useTranslation()
  const workflows = useWorkflowStore((s) => s.workflows)
  const createWorkflow = useWorkflowStore((s) => s.createWorkflow)
  const deleteWorkflow = useWorkflowStore((s) => s.deleteWorkflow)
  const renameWorkflow = useWorkflowStore((s) => s.renameWorkflow)
  const startEditing = useWorkflowStore((s) => s.startEditing)
  const [picked, setPicked] = useState<'workflows' | 'runs'>('workflows')
  const [asking, setAsking] = useState<Asking | null>(null)
  // With nothing left to open, what ran before is all there is to see.
  const tab = workflows.length === 0 ? 'runs' : picked

  return (
    <div
      className={cn(
        PAGE_COLUMN_FLUSH,
        // As wide as its two tabs need in this language, whatever the names
        // of the workflows are: those are cut, the tabs are not.
        'flex w-max max-w-[280px] min-w-[190px] shrink-0 flex-col gap-[5px] p-2.5',
      )}
    >
      <div className="flex h-[34px] shrink-0 items-center gap-[3px]">
        <div role="tablist" className="flex min-w-0 flex-1 gap-[3px]">
          {(['workflows', 'runs'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              disabled={id === 'workflows' && workflows.length === 0}
              onClick={() => setPicked(id)}
              className={cn(
                PICK,
                'min-w-0 shrink px-[11px]',
                tab === id && PICK_ON,
              )}
            >
              <span className="truncate">
                {id === 'workflows'
                  ? t('workflows.list.workflows')
                  : t('workflows.list.runs')}
              </span>
            </button>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                className={cn(
                  HEADER_ICON,
                  'hover:bg-raised data-popup-open:bg-raised',
                )}
                aria-label={t('workflows.sidebar.createTitle')}
                title={t('workflows.sidebar.createTitle')}
              />
            }
          >
            <Plus className="size-[18px]" strokeWidth={2.25} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            {/* First, because describing a plan is faster than drawing one. */}
            <DropdownMenuItem
              onClick={() => askAssistant(t('assistantDock.suggest.workflows'))}
            >
              <AssistantMark className="size-4 text-field-iris" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{t('assistant.buildWithAi')}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {t('assistant.buildWithAiHint')}
                </span>
              </span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setAsking({ what: 'name' })}>
              <FilePlus2 className="size-3.5" />
              {t('workflows.emptyState.blankLabel')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                {t('workflows.emptyState.shelf')}
              </DropdownMenuLabel>
              {WORKFLOW_TEMPLATES.map((template) => (
                <DropdownMenuItem
                  key={template.id}
                  onClick={() => leave(() => applyWorkflowTemplate(template))}
                >
                  {t(`workflows.templates.${template.id}.title`, {
                    defaultValue: template.title,
                  })}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {tab === 'runs' ? (
        <Runs />
      ) : (
        <div className="flex min-h-0 w-0 min-w-full flex-1 flex-col gap-[5px] overflow-y-auto [scrollbar-width:none]">
          {workflows.map(({ id, name }) => (
            <FlowRow
              key={id}
              name={name}
              selected={id === selectedId}
              onSelect={() => onSelect(id)}
            >
              <DropdownMenuItem
                onClick={() => setAsking({ what: 'rename', id, name })}
              >
                <Pencil className="size-3.5" />
                {t('workflows.sidebar.renameButton')}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setAsking({ what: 'delete', id, name })}
              >
                <Trash2 className="size-3.5" />
                {t('common.delete')}
              </DropdownMenuItem>
            </FlowRow>
          ))}
        </div>
      )}

      {asking?.what === 'name' ? (
        <NameDialog
          title={t('workflows.sidebar.createTitle')}
          placeholder={t('workflows.sidebar.namePlaceholder')}
          action={t('common.create')}
          onName={(name) => leave(() => startEditing(createWorkflow(name)))}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {asking?.what === 'rename' ? (
        <NameDialog
          title={t('workflows.sidebar.renameTitle')}
          placeholder={t('workflows.sidebar.namePlaceholder')}
          action={t('workflows.sidebar.renameButton')}
          initial={asking.name}
          onName={(name) => renameWorkflow(asking.id, name)}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {asking?.what === 'delete' ? (
        <RemoveDialog
          title={t('workflows.list.deleteTitle', { name: asking.name })}
          description={t('workflows.sidebar.deleteDescription')}
          onRemove={() => deleteWorkflow(asking.id)}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </div>
  )
}

// ── Runs ─────────────────────────────────────────────────────────────

/** The message after a run is gone in seconds. This is where it can be read. */
function Runs() {
  const { t } = useTranslation()
  const runs = useWorkflowRunStore((s) => s.runs)
  const clear = useWorkflowRunStore((s) => s.clear)
  const [openId, setOpenId] = useState<string | null>(null)
  return (
    <>
      <div className="flex min-h-0 w-0 min-w-full flex-1 flex-col gap-[5px] overflow-y-auto [scrollbar-width:none]">
        {runs.length === 0 ? (
          <p className="px-1 py-2 text-[13px] text-pretty text-muted-foreground">
            {t('workflows.list.noRuns')}
          </p>
        ) : null}
        {runs.map((run) => (
          <Run
            key={run.id}
            run={run}
            open={openId === run.id}
            onToggle={() => setOpenId(openId === run.id ? null : run.id)}
          />
        ))}
      </div>
      {runs.length > 0 ? (
        <Button variant="ghost" size="sm" className="shrink-0" onClick={clear}>
          {t('workflows.sidebar.clearHistory')}
        </Button>
      ) : null}
    </>
  )
}

const OUTCOME = {
  completed: 'text-up',
  partial: 'text-caution',
  failed: 'text-down',
  cancelled: '',
} as const

function Run({
  run,
  open,
  onToggle,
}: {
  run: WorkflowRunRecord
  open: boolean
  onToggle: () => void
}) {
  const { t, i18n } = useTranslation()
  const registry = useWorkflowStepRegistry()
  const { results, status, workflowName } = run.result
  const count = (wanted: string) =>
    results.filter((step) => step.status === wanted).length
  const done = count('executed')
  const failed = count('failed')
  return (
    <div className="shrink-0 rounded-xl bg-well text-[12.5px] leading-[1.35] text-muted-foreground">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="group/run grid w-full cursor-pointer gap-[3px] rounded-xl px-[11px] py-[9px] text-left outline-hidden hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex items-start gap-1 text-[13.5px] font-semibold text-foreground">
          <span className="min-w-0 flex-1 wrap-anywhere">{workflowName}</span>
          <ChevronDown
            className={cn(
              'mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform',
              open && 'rotate-180',
            )}
          />
        </span>
        <span>
          {run.pair}, {shortMoment(run.timestamp, i18n.language)}
        </span>
        <span>
          <b className={cn('font-medium', OUTCOME[status])}>
            {t(`workflows.runs.${status}`)}
          </b>
          {run.mode === 'paper' ? `, ${t('workflows.runs.paper')}` : null}
        </span>
        <span>
          {t('workflows.execution.summaryExecuted', { count: done })}
          {failed > 0
            ? `, ${t('workflows.execution.summaryFailed', { count: failed })}`
            : null}
        </span>
      </button>
      {open ? (
        <ul className="grid gap-2 px-[11px] pt-1 pb-3">
          {results.map((step) => (
            <li key={step.stepId} className="flex items-start gap-2">
              <StepTile
                type={step.stepType}
                definition={registry.getDefinition(step.stepType)}
                size="sm"
                className={cn(step.status === 'skipped' && 'opacity-45')}
              />
              <span className="min-w-0">
                <span className="block font-medium text-foreground">
                  {stepTypeLabelById(
                    t,
                    'workflows',
                    step.stepType,
                    step.stepLabel,
                  )}
                </span>
                <span
                  className={cn(
                    'block wrap-anywhere',
                    step.status === 'failed' && 'text-down',
                  )}
                >
                  {t(`workflows.runs.step.${step.status}`)}
                  {step.error ? `: ${step.error}` : null}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
