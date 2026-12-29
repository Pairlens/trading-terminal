// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A workflow while it runs: one message that grows a line per step, and never
 * a second one. It stays as long as the run does, then closes into Workflows.
 */
import { Workflow } from 'lucide-react'

import type {
  StepExecutionResult,
  WorkflowExecutionResult,
} from '@pairlens/workflow-engine/types'
import type { MessageStep } from '@/lib/messages'

import i18n from '@/lib/i18n'
import { change, say } from '@/lib/messages'
import { refusalReason } from '@/lib/messages/refusal-reason'
import { stepTypeLabelById } from '@/lib/registry-labels'

/** Long enough to read what each step did once the last one is done. */
const DONE_MS = 6000

const STATES: Record<StepExecutionResult['status'], MessageStep['state']> = {
  executed: 'done',
  skipped: 'skipped',
  failed: 'failed',
}

const STATE_KEYS: Record<StepExecutionResult['status'], string> = {
  executed: 'workflows.execution.statusExecuted',
  skipped: 'workflows.execution.statusSkipped',
  failed: 'workflows.execution.statusFailed',
}

function lineOf(result: StepExecutionResult, at: number): MessageStep {
  const name = stepTypeLabelById(
    i18n.t,
    'workflows',
    result.stepType,
    result.stepLabel,
  )
  return {
    id: `${result.stepId}:${at}`,
    // The venue's own reason belongs to the step it stopped.
    label:
      result.status === 'failed' && result.error
        ? `${name}: ${refusalReason(result.error)}`
        : name,
    state: STATES[result.status],
    value: i18n.t(STATE_KEYS[result.status]),
  }
}

/** "2 executed · 1 failed", leaving out whatever there was none of. */
export function summarizeRun(results: Array<StepExecutionResult>): string {
  const count = (status: StepExecutionResult['status']) =>
    results.filter((r) => r.status === status).length
  return (
    [
      ['workflows.execution.summaryExecuted', count('executed')],
      ['workflows.execution.summarySkipped', count('skipped')],
      ['workflows.execution.summaryFailed', count('failed')],
    ] as const
  )
    .filter(([, n]) => n > 0)
    .map(([key, n]) => i18n.t(key, { count: n }))
    .join(' · ')
}

/** Say that a run has started. Feed it each step, then how it ended. */
export function sayWorkflowRun(workflowName: string): {
  onStepComplete: (result: StepExecutionResult) => void
  onComplete: (result: WorkflowExecutionResult) => void
} {
  const results: Array<StepExecutionResult> = []
  const going: MessageStep = {
    id: 'going',
    label: i18n.t('messages.run.nextStep'),
    state: 'going',
  }
  const id = say({
    icon: Workflow,
    color: 'var(--section-workflows)',
    title: workflowName,
    detail: i18n.t('messages.run.running'),
    steps: [going],
    stays: true,
    home: 'workflows',
  })

  return {
    onStepComplete: (result) => {
      results.push(result)
      change(id, { steps: [...results.map(lineOf), going] })
    },
    onComplete: (result) => {
      const failed = result.results.some((r) => r.status === 'failed')
      change(id, {
        detail: summarizeRun(result.results) || undefined,
        steps: result.results.map(lineOf),
        // A step that failed may have left a position without its stop.
        stays: failed,
        needsYou: failed,
        ms: DONE_MS,
      })
    },
  }
}
