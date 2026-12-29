// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { sayWorkflowRun } from '../workflow-run-message'
import type { WorkflowExecutionResult } from '@pairlens/workflow-engine/types'

import { useMessagesStore } from '@/lib/messages/messages-store'

describe('a run whose stop was refused', () => {
  test('says the reason in words, not the answer of the exchange', () => {
    const run = sayWorkflowRun('Buy BTC')
    run.onComplete({
      results: [
        {
          stepId: 'a',
          stepType: 'market',
          stepLabel: 'Buy',
          status: 'executed',
        },
        {
          stepId: 'b',
          stepType: 'stop-loss',
          stepLabel: 'Stop loss',
          status: 'failed',
          error: 'bitget {"code":"40037","msg":"Apikey does not exist"}',
        },
      ],
    } as unknown as WorkflowExecutionResult)
    const [message] = useMessagesStore.getState().messages
    const label = message.steps?.[1].label
    expect(label).toEndWith(': Apikey does not exist (40037)')
    expect(message.stays).toBe(true)
  })
})
