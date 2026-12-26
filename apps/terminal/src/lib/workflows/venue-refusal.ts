// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Why an exchange would not run a plan.
 *
 * The ticket asks before it starts one. The Workflows page asks for the
 * exchange its example is drawn on, so nobody finds out at the ticket.
 */
import { checkWorkflowMarketCompat } from '@pairlens/workflow-engine/market-compat'
import type { WorkflowMarketInfo } from '@pairlens/workflow-engine/step-registry'
import type {
  WorkflowDSL,
  WorkflowStepDSL,
} from '@pairlens/workflow-engine/types'

export type RefusedStep = { type: string; label: string; reason: string }

/** The kinds of step it cannot do at all, each named once. */
export function venueRefusal(
  plan: Pick<WorkflowDSL, 'steps'>,
  venue: WorkflowMarketInfo,
): Array<RefusedStep> {
  const steps = new Map(
    checkWorkflowMarketCompat(plan, venue).map(
      ({ stepType, stepLabel, reason }) => [
        stepType,
        { type: stepType, label: stepLabel, reason },
      ],
    ),
  )
  return [...steps.values()]
}

/** Whether a step fresh from the palette could run on an exchange. */
export function runsOn(type: string, venue: WorkflowMarketInfo): boolean {
  const step: WorkflowStepDSL = {
    id: type,
    type,
    position: { x: 0, y: 0 },
    data: {},
  }
  return venueRefusal({ steps: [step] }, venue).length === 0
}
