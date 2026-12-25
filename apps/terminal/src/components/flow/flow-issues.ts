// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What the engines find wrong with a flow, in the user's own language. */
import type { TFunction } from 'i18next'

import type { FlowIssue } from './flow-commit-bar'

type EngineError = { stepId?: string; code?: string; message: string }

export function flowIssues(
  t: TFunction,
  errors: Array<EngineError>,
): Array<FlowIssue> {
  return errors.map(({ stepId, code, message }) => ({
    stepId,
    text: issueText(t, code, message),
  }))
}

function issueText(
  t: TFunction,
  code: string | undefined,
  message: string,
): string {
  switch (code) {
    case 'cycle':
      return t('flow.problem.circle')
    case 'unreachable':
      return t('flow.problem.unreachable')
    case 'unknown-step':
      return t('flow.problem.unknown')
    case 'no-entry':
      return t('flow.problem.noEntry')
    case 'no-event':
      return t('flow.problem.noEvent')
    case 'no-channel':
      return t('flow.problem.noChannel')
    case 'settings':
      // The engine names the setting, which is more than nothing in a
      // language it does not speak.
      return t('flow.problem.settings', { detail: message })
    default:
      return message
  }
}
