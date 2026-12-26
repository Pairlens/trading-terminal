// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which exits go out together, for a venue that would refuse the second one.
 */
import { beforeEach, describe, expect, it } from 'bun:test'

import { executeWorkflow } from '../executor'
import { clearRegistry, registerStepTypes } from '../step-registry'
import { getCoreStepTypes } from '../core-steps'
import type {
  ConditionalOrderParams,
  OrderExecutor,
  OrderResult,
} from '../types'

beforeEach(() => {
  clearRegistry()
  registerStepTypes(getCoreStepTypes())
})

/** One letter says what a step is: `m1` buys, `s1` stops, `t1` takes profit. */
const KINDS: Record<string, [type: string, data: Record<string, unknown>]> = {
  o: ['trigger', {}],
  m: ['market-order', { side: 'inherit', sizeMode: 'percent', size: 100 }],
  s: ['stop-loss', exit(3)],
  t: ['take-profit', exit(5)],
  x: ['split', { branches: 2 }],
  w: ['wait', { duration: 0.001, unit: 'seconds' }],
  c: ['condition', { conditionType: 'price-above', value: 1 }],
}

function exit(triggerValue: number) {
  return {
    triggerMode: 'percent',
    triggerValue,
    sizePercent: 100,
    orderType: 'market',
  }
}

/** Runs `paths` ('o m s1 t1') and says what was handed to the venue. */
async function run(
  paths: Array<string>,
  {
    together = true,
    answer = () => ({ success: true }),
    onPlace,
  }: {
    together?: boolean
    answer?: (order: ConditionalOrderParams) => OrderResult
    onPlace?: (cancel: () => void) => void
  } = {},
) {
  const abort = new AbortController()
  const groups: Array<Array<string>> = []
  const orders: Array<ConditionalOrderParams> = []
  const place = async (
    exits: Array<ConditionalOrderParams>,
    bought = '0.50000000',
  ) => {
    // 100 USDT at 200.
    expect(bought).toBe('0.50000000')
    groups.push(exits.map((order) => order.triggerType))
    orders.push(...exits)
    onPlace?.(() => abort.abort())
    return exits.map(answer)
  }
  const executor: OrderExecutor = {
    placeMarketOrder: async () => ({ success: true, orderId: 'entry' }),
    placeLimitOrder: async () => ({ success: true, orderId: 'limit' }),
    placeConditionalOrder: async (order) => (await place([order]))[0],
    ...(together ? { placeExits: place } : {}),
    getCurrentPrice: async () => 200,
  }
  const ids = [...new Set(paths.flatMap((path) => path.split(' ')))]
  const links = new Set(
    paths.flatMap((path) => {
      const steps = path.split(' ')
      return steps.slice(1).map((id, i) => `${steps[i]} ${id}`)
    }),
  )
  const result = await executeWorkflow(
    {
      version: 1,
      id: 'wf',
      name: 'wf',
      createdAt: 0,
      updatedAt: 0,
      steps: ids.map((id) => {
        const [type, data] = KINDS[id[0]]
        return { id, type, data, position: { x: 0, y: 0 } }
      }),
      edges: [...links].map((link) => {
        const [source, target] = link.split(' ') as [string, string]
        return { id: link, source, target }
      }),
    },
    {
      workflowId: 'wf',
      market: 'binance',
      pair: 'SOL-USDT',
      side: 'buy',
      amount: '100',
      tgtCcy: 'quote_ccy',
      mode: 'live',
    },
    executor,
    { signal: abort.signal },
  )
  const status = Object.fromEntries(
    result.results.map((step) => [step.stepId, step.status]),
  )
  return { groups, orders, status, result }
}

describe('exits of one trade', () => {
  it('go out together wherever the plan draws them', async () => {
    for (const paths of [
      ['o m s1 t1'],
      ['o m s1', 'o m t1'],
      ['o m x s1', 'o m x t1'],
      ['o m s1', 'o m x t1'],
      ['o m w s1 t1'],
      ['o m c s1', 'o m c t1'],
    ]) {
      const { groups, orders, status } = await run(paths)
      expect({ paths, groups }).toEqual({ paths, groups: [['sl', 'tp']] })
      expect(orders.map((order) => [order.size, order.triggerPrice])).toEqual([
        ['0.50000000', '194'],
        ['0.50000000', '210'],
      ])
      expect(status).toMatchObject({ s1: 'executed', t1: 'executed' })
    }
  })

  it('go out with every other one of the same trade', async () => {
    const { groups } = await run(['o m s1 t1 t2', 'o m x s2'])
    expect(groups.map((group) => group.sort())).toEqual([
      ['sl', 'sl', 'tp', 'tp'],
    ])
  })

  it('leave out what is decided later or closes something else', async () => {
    expect((await run(['o m s1', 'o m w t1'])).groups).toEqual([['sl'], ['tp']])
    expect((await run(['o m s1 c t1'])).groups).toEqual([['sl'], ['tp']])
    expect((await run(['o m1 s1', 'o m2 t1'])).groups).toEqual([['sl'], ['tp']])
    // Two paths meet at the take profit, and it waits for both.
    expect((await run(['o m s1 t1', 'o m w t1'])).groups).toEqual([
      ['sl'],
      ['tp'],
    ])
  })

  it('go one by one where the venue takes them that way', async () => {
    const { groups } = await run(['o m s1 t1'], { together: false })
    expect(groups).toEqual([['sl'], ['tp']])
  })

  it('each say how their own order went', async () => {
    const refused = await run(['o m s1 t1'], {
      answer: ({ triggerType }) =>
        triggerType === 'tp'
          ? { success: false, error: 'too small' }
          : { success: true, orderId: 'a-stop' },
    })
    expect(refused.result.status).toBe('partial')
    expect(refused.result.results.slice(-2)).toMatchObject([
      { stepId: 's1', status: 'executed', orderId: 'a-stop' },
      { stepId: 't1', status: 'failed', error: 'too small' },
    ])
  })

  it('say they went out even after the one before them failed', async () => {
    // The take profit is at the exchange. "Skipped" would hide an open order.
    const { status } = await run(['o m s1 x t1 w'], {
      answer: ({ triggerType }) => ({ success: triggerType === 'tp' }),
    })
    expect(status).toMatchObject({ s1: 'failed', t1: 'executed' })
  })

  it('say they went out even when the run is cancelled', async () => {
    const { status } = await run(['o m s1 t1 w'], {
      onPlace: (cancel) => cancel(),
    })
    expect(status).toMatchObject({
      s1: 'executed',
      t1: 'executed',
      w: 'skipped',
    })
  })

  it('all fail when nothing came back', async () => {
    const { status } = await run(['o m s1 t1'], {
      onPlace: () => {
        throw new Error('no answer')
      },
    })
    expect(status).toMatchObject({ s1: 'failed', t1: 'failed' })
  })
})
