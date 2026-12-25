// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeAll, describe, expect, test } from 'bun:test'

import { getCoreStepTypes } from '@pairlens/workflow-engine/core-steps'
import { registerStepTypes } from '@pairlens/workflow-engine/step-registry'
import { runsOn, venueRefusal } from '../venue-refusal'
import type { WorkflowStepDSL } from '@pairlens/workflow-engine/types'

beforeAll(() => registerStepTypes(getCoreStepTypes()))

const OKX = { marketId: 'okx', triggerOrders: true }
const BINANCE = {
  marketId: 'binance',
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

  test('an exchange that takes exits at market runs the plan', () => {
    expect(venueRefusal(plan, OKX)).toBeNull()
  })

  test('one that wants a limit price on them does not', () => {
    expect(venueRefusal(plan, BINANCE)).toEqual({ kind: 'limit-price' })
  })

  test('with a limit price it does', () => {
    const limited = {
      steps: plan.steps.map((one) => ({
        ...one,
        data: { orderType: 'limit', limitPrice: 100 },
      })),
    }
    expect(venueRefusal(limited, BINANCE)).toBeNull()
  })

  test('a kind of step an exchange lacks is named once', () => {
    const two = { steps: [...plan.steps, step('stop-loss', {}, 'second')] }
    const refusal = venueRefusal(two, MEXC)
    expect(refusal?.kind).toBe('steps')
    expect(
      refusal?.kind === 'steps' ? refusal.steps.map((one) => one.type) : [],
    ).toEqual(['stop-loss'])
  })

  test('a plan without exits runs anywhere', () => {
    const plain = { steps: plan.steps.slice(0, 2) }
    expect(venueRefusal(plain, BINANCE)).toBeNull()
    expect(venueRefusal(plain, MEXC)).toBeNull()
  })
})

describe('runsOn', () => {
  test('a new exit is at market, so the palette leaves out both kinds', () => {
    expect(runsOn('stop-loss', OKX)).toBe(true)
    expect(runsOn('stop-loss', BINANCE)).toBe(false)
    expect(runsOn('take-profit', BINANCE)).toBe(false)
    expect(runsOn('stop-loss', MEXC)).toBe(false)
    expect(runsOn('market-order', BINANCE)).toBe(true)
  })
})
