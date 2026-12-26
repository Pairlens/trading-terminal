// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeAll, describe, expect, test } from 'bun:test'

import { getCoreStepTypes } from '@pairlens/workflow-engine/core-steps'
import { registerStepTypes } from '@pairlens/workflow-engine/step-registry'
import { runsOn, venueRefusal } from '../venue-refusal'
import type { WorkflowStepDSL } from '@pairlens/workflow-engine/types'

beforeAll(() => registerStepTypes(getCoreStepTypes()))

const OKX = { marketId: 'okx', triggerOrders: true }
// Its stops need a limit price, which the ticket gives them.
const COINBASE = {
  marketId: 'coinbase',
  triggerOrders: true,
  triggerNeedsLimitPrice: true,
}
const MEXC = { marketId: 'mexc', triggerOrders: false }

const step = (
  type: string,
  data: Record<string, unknown> = {},
  id = type,
): WorkflowStepDSL => ({ id, type, position: { x: 0, y: 0 }, data })

describe('venueRefusal', () => {
  const plan = {
    steps: [
      step('trigger'),
      step('market-order'),
      step('stop-loss', { orderType: 'market' }),
      step('take-profit', { orderType: 'market' }),
    ],
  }

  test('an exchange that rests a stop loss runs the plan', () => {
    expect(venueRefusal(plan, OKX)).toEqual([])
    expect(venueRefusal(plan, COINBASE)).toEqual([])
  })

  test('a kind of step an exchange lacks is named once', () => {
    const two = { steps: [...plan.steps, step('stop-loss', {}, 'second')] }
    expect(venueRefusal(two, MEXC).map((one) => one.type)).toEqual([
      'stop-loss',
    ])
  })

  test('a plan without exits runs anywhere', () => {
    const plain = { steps: plan.steps.slice(0, 2) }
    expect(venueRefusal(plain, MEXC)).toEqual([])
  })
})

describe('runsOn', () => {
  test('the palette leaves out what the exchange cannot do', () => {
    expect(runsOn('stop-loss', OKX)).toBe(true)
    expect(runsOn('stop-loss', COINBASE)).toBe(true)
    expect(runsOn('take-profit', COINBASE)).toBe(true)
    expect(runsOn('stop-loss', MEXC)).toBe(false)
    expect(runsOn('take-profit', MEXC)).toBe(true)
  })
})
