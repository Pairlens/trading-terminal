// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { stepHome } from '../step-home'

const trigger = { id: 'start', type: 'trigger', data: {} }
const buy = { id: 'buy', type: 'market-order', data: { side: 'inherit' } }
const close = { id: 'out', type: 'market-order', data: { side: 'opposite' } }
const wait = { id: 'wait', type: 'wait', data: {} }

const stop = { type: 'stop-loss', category: 'exit' }
const market = { type: 'market-order', category: 'order' }
const limit = { type: 'limit-order', category: 'order' }
const pause = { type: 'wait', category: 'logic' }

describe('stepHome', () => {
  it('puts an exit under the order that opens, not under Order Input', () => {
    const steps = [trigger, close, buy, wait]
    expect(stepHome(stop, steps, null)).toBe('buy')
    expect(stepHome(stop, steps, 'start')).toBe('buy')
    expect(stepHome(market, steps, 'start')).toBe('buy')
    expect(stepHome(pause, steps, null)).toBe('buy')
  })

  it('leaves a limit order beside the first one, because it opens its own', () => {
    expect(stepHome(limit, [trigger, buy], null)).toBeNull()
    expect(stepHome(limit, [trigger, buy], 'start')).toBe('start')
  })

  it('goes where the user points otherwise', () => {
    const steps = [trigger, buy, wait]
    expect(stepHome(stop, steps, 'wait')).toBe('wait')
    expect(stepHome(pause, steps, 'start')).toBe('start')
  })

  it('has nowhere better to go when nothing opens yet', () => {
    expect(stepHome(stop, [trigger, close], null)).toBeNull()
    expect(stepHome(market, [trigger], 'start')).toBe('start')
  })
})
