// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A ready-made plan, run the way the ticket runs it, read at the last point
 * before an exchange plugin takes over.
 *
 * The engine and the ticket were each right about their own half: one sent
 * sizes in the ticket's currency, the other took them as coins. So this runs
 * both, on the plans the app ships.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { getCoreStepTypes } from '@pairlens/workflow-engine/core-steps'
import { executeWorkflow } from '@pairlens/workflow-engine/executor'
import {
  clearRegistry,
  registerStepTypes,
} from '@pairlens/workflow-engine/step-registry'

import { createTicketExecutor } from '../ticket-executor'
import type { TicketExecutorOptions } from '../ticket-executor'
import {
  WORKFLOW_TEMPLATES,
  workflowTemplateGraph,
} from '@/components/workflows/workflow-templates'

beforeEach(() => {
  clearRegistry()
  registerStepTypes(getCoreStepTypes())
})
afterEach(clearRegistry)

type Order = Record<string, unknown>

const PRICE = 200

async function run(
  templateId: string,
  ticket: {
    side: 'buy' | 'sell'
    amount: string
    quote?: boolean
    perp?: TicketExecutorOptions['perp']
    account?: TicketExecutorOptions['account']
    triggerOrders?: boolean
    /** Coins the account has to sell, read after each order. */
    held?: (orders: Array<Order>) => number | null
  },
): Promise<Array<Order>> {
  const template = WORKFLOW_TEMPLATES.find((t) => t.id === templateId)!
  const orders: Array<Order> = []
  await executeWorkflow(
    {
      version: 1,
      id: 'wf',
      name: 'wf',
      createdAt: 0,
      updatedAt: 0,
      ...workflowTemplateGraph(template),
    },
    {
      workflowId: 'wf',
      market: 'venue',
      pair: ticket.perp ? 'SOL-USDT-USDT' : 'SOL-USDT',
      side: ticket.side,
      amount: ticket.amount,
      tgtCcy: ticket.quote ? 'quote_ccy' : 'base_ccy',
      mode: 'live',
    },
    createTicketExecutor({
      // A connector answers with an id and nothing about the fill.
      placeOrder: async (order) => {
        orders.push(order)
        return { success: true, orderId: `o${orders.length}` }
      },
      latestPrice: () => PRICE,
      triggerOrders: ticket.triggerOrders ?? true,
      account: ticket.account ?? { id: 'cred', mode: 'live' },
      ...(ticket.perp ? { perp: ticket.perp } : {}),
      ...(ticket.held ? { heldCoins: async () => ticket.held!(orders) } : {}),
      settleMs: 1,
    }),
  )
  return orders
}

/** Coins an order is for, whichever way it was sized. */
const coins = (o: Order) =>
  o['tgtCcy'] === 'quote_ccy' ? Number(o['size']) / PRICE : Number(o['size'])

const trigger = (o: Order) => {
  const t = o['trigger'] as
    { triggerType: string; triggerPrice: string } | undefined
  return t ? [t.triggerType, Number(t.triggerPrice)] : null
}

describe('ready-made plans on a spot account, 100 USDT typed', () => {
  const ticket = { side: 'buy', amount: '100', quote: true } as const

  it('buys once, then rests a stop and a target for what it bought', async () => {
    const [entry, ...exits] = await run('bracket', ticket)
    expect(entry).toMatchObject({
      type: 'market',
      side: 'buy',
      size: '100',
      tgtCcy: 'quote_ccy',
      credentialId: 'cred',
    })
    expect(exits.map((o) => [o['side'], coins(o), trigger(o)])).toEqual([
      ['sell', 0.5, ['sl', 194]],
      ['sell', 0.5, ['tp', 210]],
    ])
  })

  it('never sells more than it bought when it scales out', async () => {
    const [entry, ...exits] = await run('scale-out', ticket)
    expect(coins(entry)).toBe(0.5)
    expect(exits).toHaveLength(3)
    expect(exits.reduce((sum, o) => sum + coins(o), 0)).toBeCloseTo(0.5, 6)
  })

  it('spends what was typed on the ladder, not a hundred coins', async () => {
    const rungs = await run('ladder-entry', ticket)
    const spent = rungs.reduce(
      (sum, o) => sum + Number(o['size']) * Number(o['price']),
      0,
    )
    expect(rungs).toHaveLength(2)
    expect(spent).toBeCloseTo(100, 4)
  })

  it('has no futures terms on a spot order', async () => {
    for (const order of await run('bracket', ticket)) {
      expect(order).not.toHaveProperty('reduceOnly')
      expect(order).not.toHaveProperty('leverage')
    }
  })
})

describe('ready-made plans on a perpetual', () => {
  it('opens with the leverage the ticket shows and only closes after', async () => {
    const orders = await run('bracket', {
      side: 'buy',
      amount: '10',
      perp: { reduceOnly: false, leverage: 5 },
    })
    expect(
      orders.map((o) => [o['size'], o['reduceOnly'], o['leverage']]),
    ).toEqual([
      ['10', undefined, 5],
      ['10', true, undefined],
      ['10', true, undefined],
    ])
    // Contracts, whichever currency the engine sized the ticket in.
    expect(new Set(orders.map((o) => o['tgtCcy']))).toEqual(
      new Set(['contracts']),
    )
  })

  it('puts the exits of a short on the right sides of the price', async () => {
    const [entry, ...exits] = await run('bracket', {
      side: 'sell',
      amount: '10',
      perp: { reduceOnly: false },
    })
    expect(entry['side']).toBe('sell')
    expect(exits.map((o) => [o['side'], trigger(o)])).toEqual([
      ['buy', ['sl', 206]],
      ['buy', ['tp', 190]],
    ])
  })

  it('keeps the reduce-only switch on every order', async () => {
    const orders = await run('bracket', {
      side: 'sell',
      amount: '10',
      perp: { reduceOnly: true, leverage: 5 },
    })
    expect(orders.every((o) => o['reduceOnly'] === true)).toBe(true)
    expect(orders.some((o) => 'leverage' in o)).toBe(false)
  })
})

describe('ready-made plans from a wallet', () => {
  it('spends money on the swap and rests the target in coins', async () => {
    const [entry, target] = await run('bracket', {
      side: 'buy',
      amount: '100',
      quote: true,
      account: { walletId: 'w', slippageBps: 50 },
      triggerOrders: false,
    })
    expect(entry).toMatchObject({ size: '100', walletId: 'w', mode: 'live' })
    // The stop is refused on a venue without trigger orders, so this is next.
    expect(target).toMatchObject({ type: 'limit', side: 'sell', price: '210' })
    expect(Number(target['size'])).toBe(0.5)
  })
})

describe('an exit after the venue took its fee out of the coins', () => {
  const ticket = { side: 'buy', amount: '100', quote: true } as const
  const sold = (orders: Array<Order>) =>
    orders.filter((o) => o['side'] === 'sell').map((o) => o['size'])

  it('sells what there is, not a little more', async () => {
    const orders = await run('bracket', { ...ticket, held: () => 0.4995 })
    expect(sold(orders)).toEqual(['0.49950000', '0.49950000'])
  })

  it('leaves the last part of a staged exit with what the others left', async () => {
    const orders = await run('scale-out', {
      ...ticket,
      // A venue that sets coins aside for each resting exit.
      held: (sent) =>
        0.4995 - sold(sent).reduce((sum, size) => sum + Number(size), 0),
    })
    const total = sold(orders).reduce((sum, size) => sum + Number(size), 0)
    expect(total).toBeCloseTo(0.4995, 6)
  })

  it('waits for a buy that is booked a moment later', async () => {
    let looks = 0
    const orders = await run('bracket', {
      ...ticket,
      held: () => (++looks < 3 ? 0 : 0.4995),
    })
    expect(sold(orders)[0]).toBe('0.49950000')
  })

  it('sends the full size when the balance is unknown, or is no fee', async () => {
    const full = ['0.50000000', '0.50000000']
    expect(sold(await run('bracket', { ...ticket, held: () => null }))).toEqual(
      full,
    )
    expect(sold(await run('bracket', { ...ticket, held: () => 0.2 }))).toEqual(
      full,
    )
    expect(sold(await run('bracket', { ...ticket, held: () => 9 }))).toEqual(
      full,
    )
  })

  it('still sends the stop loss first', async () => {
    const orders = await run('bracket', { ...ticket, held: () => 0.4995 })
    expect(orders.map((o) => trigger(o)?.[0])).toEqual([undefined, 'sl', 'tp'])
  })
})
