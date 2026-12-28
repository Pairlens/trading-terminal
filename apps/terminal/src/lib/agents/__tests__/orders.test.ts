// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test'

import {
  agentOrder,
  askForOrder,
  decided,
  dismissAgentOrder,
  orderWords,
  sendAgentOrder,
  shareAgentOrders,
  withdrawAgentOrder,
} from '../orders'
import type { AgentOrderReport } from '@/stores/agent-orders-store'
import { nextUp, useAgentOrdersStore } from '@/stores/agent-orders-store'

const claude = {
  id: 'claude',
  name: 'Claude Code',
  app: 'claude-code',
} as const
const codex = { id: 'codex', name: 'Codex', app: 'codex' } as const

function ask(agent: typeof claude | typeof codex = claude): AgentOrderReport {
  const asked = askForOrder(agent, {
    kind: 'place',
    order: {
      market: 'okx',
      pair: 'BTC-USDT',
      side: 'buy',
      type: 'market',
      size: 0.01,
    },
  })
  if (!asked) throw new Error('Not asked')
  return asked
}

const onScreen = () =>
  useAgentOrdersStore
    .getState()
    .orders.filter((order) => order.shown)
    .map((order) => order.id)

const taken = async () => ({ success: true, orderId: '1' })

beforeEach(() => useAgentOrdersStore.setState({ orders: [] }))

describe('an order that waits', () => {
  test('goes out once, however often somebody holds', async () => {
    const { id } = ask()
    let sent = 0
    const send = async () => {
      sent += 1
      return taken()
    }
    const [first, second] = await Promise.all([
      sendAgentOrder(id, 'live', send),
      sendAgentOrder(id, 'live', send),
    ])
    expect(sent).toBe(1)
    expect(first.success).toBe(true)
    expect(second.success).toBe(false)
    expect((await sendAgentOrder(id, 'live', send)).success).toBe(false)
    expect(sent).toBe(1)
    expect(agentOrder('claude', id)).toMatchObject({
      state: 'done',
      mode: 'live',
    })
  })

  test('that was refused is over', async () => {
    const { id } = ask()
    await sendAgentOrder(id, 'live', async () => ({
      success: false,
      error: 'okx {"msg":"Insufficient balance","code":"51008"}',
    }))
    const report = agentOrder('claude', id)
    expect(report?.state).toBe('refused')
    expect(orderWords(report as AgentOrderReport)).toMatchObject({
      status: 'refused',
      reason: 'Insufficient balance (51008)',
    })
    expect((await sendAgentOrder(id, 'live', taken)).success).toBe(false)
  })

  test('that somebody said no to never goes out', async () => {
    const { id } = ask()
    dismissAgentOrder(id)
    expect((await sendAgentOrder(id, 'live', taken)).success).toBe(false)
    expect(agentOrder('claude', id)?.state).toBe('dismissed')
    expect(onScreen()).toEqual([])
  })

  test('that is on its way out is not called back', async () => {
    const { id } = ask()
    let arrive = () => {}
    const sending = sendAgentOrder(
      id,
      'live',
      () =>
        new Promise((done) => {
          arrive = () => done({ success: true })
        }),
    )
    withdrawAgentOrder(id)
    dismissAgentOrder(id)
    arrive()
    expect((await sending).success).toBe(true)
    // The second would have hidden an order that is now open.
    expect(agentOrder('claude', id)?.state).toBe('done')
  })

  test('is one of three at most, for each agent', () => {
    ask()
    ask()
    const third = ask()
    expect(() => ask()).toThrow('Not asked')
    ask(codex)
    dismissAgentOrder(third.id)
    ask()
  })

  test('comes before one that was refused and is still there to read', async () => {
    const { id: refused } = ask()
    await sendAgentOrder(refused, 'paper', async () => ({
      success: false,
      error: 'Not enough USDT',
    }))
    const front = () => nextUp(useAgentOrdersStore.getState().orders)?.id
    expect(front()).toBe(refused)
    const { id } = ask()
    expect(front()).toBe(id)
  })

  test('is no business of another agent', () => {
    const { id } = ask()
    expect(agentOrder('codex', id)).toBeNull()
  })
})

describe('time', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  test('runs out after five minutes, and then nothing can be sent', async () => {
    const { id } = ask()
    jest.advanceTimersByTime(5 * 60_000 - 1)
    expect(agentOrder('claude', id)?.state).toBe('waiting')
    jest.advanceTimersByTime(1)
    expect(agentOrder('claude', id)?.state).toBe('expired')
    expect(onScreen()).toEqual([])
    expect((await sendAgentOrder(id, 'live', taken)).success).toBe(false)
  })

  test('an agent waits forty seconds, and hears that it is still open', async () => {
    const { id } = ask()
    const answer = decided('claude', id)
    jest.advanceTimersByTime(40_000)
    const report = await answer
    expect(orderWords(report as AgentOrderReport)).toMatchObject({
      status: 'waiting_for_the_user',
      requestId: id,
    })
  })
})

test('an order asked in another window is known in this one', async () => {
  const stop = shareAgentOrders()
  const other = new BroadcastChannel('pairlens:agent-orders')
  other.postMessage({
    id: 'there',
    agentId: 'claude',
    kind: 'place',
    state: 'done',
    until: 0,
    mode: 'paper',
  } satisfies AgentOrderReport)
  for (let i = 0; i < 100 && !agentOrder('claude', 'there'); i++) {
    await new Promise((done) => setTimeout(done, 5))
  }
  expect(await decided('claude', 'there')).toMatchObject({ state: 'done' })
  other.close()
  stop()
})
