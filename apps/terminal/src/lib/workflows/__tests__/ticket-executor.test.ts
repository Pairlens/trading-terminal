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

import {
  createTicketExecutor,
  limitsStopLoss,
  shareCoins,
} from '../ticket-executor'
import type { TicketExecutorOptions } from '../ticket-executor'
import type {
  ConditionalOrderParams,
  StepExecutionResult,
} from '@pairlens/workflow-engine/types'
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
    needsLimit?: TicketExecutorOptions['needsLimit']
    brackets?: boolean
    /** What the venue says to an order. Left out, it takes them all. */
    refuse?: (order: Order) => string | undefined
    /** Coins the account has to sell, read after each order. */
    held?: (orders: Array<Order>) => number | null
    onResults?: (results: Array<StepExecutionResult>) => void
  },
): Promise<Array<Order>> {
  const template = WORKFLOW_TEMPLATES.find((t) => t.id === templateId)!
  const orders: Array<Order> = []
  const { results } = await executeWorkflow(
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
        const error = ticket.refuse?.(order)
        if (error) return { success: false, error }
        return { success: true, orderId: `o${orders.length}` }
      },
      latestPrice: () => PRICE,
      triggerOrders: ticket.triggerOrders ?? true,
      needsLimit: ticket.needsLimit,
      brackets: ticket.brackets,
      account: ticket.account ?? { id: 'cred', mode: 'live' },
      ...(ticket.perp ? { perp: ticket.perp } : {}),
      ...(ticket.held ? { heldCoins: async () => ticket.held!(orders) } : {}),
      settleMs: 1,
    }),
  )
  ticket.onResults?.(results)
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
  const inTotal = (sizes: Array<unknown>) =>
    sizes.reduce<number>((sum, size) => sum + Number(size), 0)

  it('sells what there is, not a little more', async () => {
    const orders = await run('bracket', { ...ticket, held: () => 0.4995 })
    expect(sold(orders)).toEqual(['0.49950000', '0.49950000'])
  })

  it('leaves the last part of a staged exit with what the others left', async () => {
    const orders = await run('scale-out', {
      ...ticket,
      // A venue that sets coins aside for each resting exit.
      held: (sent) => 0.4995 - inTotal(sold(sent)),
    })
    expect(inTotal(sold(orders))).toBeCloseTo(0.4995, 6)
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

describe('a venue that takes a stop loss only with a limit price', () => {
  const ticket = { side: 'buy', amount: '100', quote: true } as const

  it('gives the stop room to sell and rests the target as a limit', async () => {
    const [, stop, target] = await run('bracket', {
      ...ticket,
      needsLimit: true,
    })
    expect(stop['type']).toBe('limit')
    expect(trigger(stop)).toEqual(['sl', 194])
    expect(Number(stop['price'])).toBeCloseTo(184.3, 6)
    expect(target).toMatchObject({ type: 'limit', price: '210' })
    expect(trigger(target)).toBeNull()
  })

  it('does so only on the side that needs it', async () => {
    const long = await run('bracket', { ...ticket, needsLimit: 'buy' })
    expect(long.map((o) => o['type'])).toEqual(['market', 'market', 'market'])
    const [, stop, target] = await run('bracket', {
      ...ticket,
      side: 'sell',
      needsLimit: 'buy',
    })
    // It buys back, so the room is above its price.
    expect(trigger(stop)).toEqual(['sl', 206])
    expect(Number(stop['price'])).toBeCloseTo(216.3, 6)
    expect(target).toMatchObject({ side: 'buy', type: 'limit', price: '190' })
  })

  it('is said before the plan runs, unless the plan names a limit', () => {
    const coinbase = { marketId: 'coinbase', triggerNeedsLimitPrice: true }
    const plan = (type: string, orderType: string) => ({
      steps: [{ id: 'x', type, position: { x: 0, y: 0 }, data: { orderType } }],
    })
    expect(limitsStopLoss(plan('stop-loss', 'market'), coinbase)).toBe(true)
    expect(limitsStopLoss(plan('stop-loss', 'limit'), coinbase)).toBe(false)
    expect(limitsStopLoss(plan('take-profit', 'market'), coinbase)).toBe(false)
    expect(
      limitsStopLoss(plan('stop-loss', 'market'), {
        marketId: 'gate',
        triggerNeedsLimitPrice: 'buy',
      }),
    ).toBe(false)
  })
})

describe('a venue that sets the coins aside for the first exit', () => {
  const ticket = {
    side: 'buy',
    amount: '100',
    quote: true,
    brackets: true,
  } as const

  it('gets the stop loss and the take profit as one order', async () => {
    const orders = await run('bracket', { ...ticket, held: () => 0.4995 })
    expect(orders).toHaveLength(2)
    expect(orders[1]).toEqual({
      market: 'venue',
      pair: 'SOL-USDT',
      side: 'sell',
      type: 'market',
      size: '0.49950000',
      tgtCcy: 'base_ccy',
      bracket: { stopPrice: '194', targetPrice: '210' },
      credentialId: 'cred',
      mode: 'live',
      analyticsSource: 'workflow',
    })
  })

  it('still gets the stop loss when it refuses the two together', async () => {
    let results: Array<StepExecutionResult> = []
    const orders = await run('bracket', {
      ...ticket,
      refuse: (order) => (order['bracket'] ? 'price too close' : undefined),
      onResults: (all) => (results = all),
    })
    expect(orders.slice(1).map((o) => trigger(o) ?? 'both')).toEqual([
      'both',
      ['sl', 194],
    ])
    const said = Object.fromEntries(
      results.map((r) => [r.stepType, [r.status, r.error]]),
    )
    expect(said['stop-loss']).toEqual(['executed', undefined])
    expect(said['take-profit']).toEqual(['failed', 'price too close'])
  })

  it('gets targets that share no coins one by one', async () => {
    const [, ...exits] = await run('scale-out', ticket)
    expect(exits.map((o) => trigger(o)?.[0])).toEqual(['tp', 'tp', 'tp'])
  })

  it('never gets a pair to buy back with, or one on a perpetual', async () => {
    const short = await run('bracket', { ...ticket, side: 'sell' })
    const perp = await run('bracket', {
      ...ticket,
      perp: { reduceOnly: false },
    })
    for (const orders of [short, perp]) {
      expect(orders).toHaveLength(3)
      expect(orders.some((o) => o['bracket'])).toBe(false)
    }
  })
})

describe('shareCoins', () => {
  /** `sl 194 1` sells one coin at 194. */
  const exits = (...lines: Array<string>) =>
    lines.map((line): ConditionalOrderParams => {
      const [triggerType, triggerPrice, size] = line.split(' ')
      return {
        market: 'venue',
        pair: 'SOL-USDT',
        side: 'sell',
        size,
        triggerPrice,
        triggerType: triggerType as 'tp' | 'sl',
        orderType: 'market',
      }
    })
  const share = (...lines: Array<string>) => {
    const { pairs, left } = shareCoins(exits(...lines), 1)
    return { pairs: pairs.map((p) => [p.stop, p.target, p.size]), left }
  }

  it('ties a stop for everything to every target', () => {
    expect(share('sl 194 1', 'tp 210 0.5', 'tp 220 0.5')).toEqual({
      pairs: [
        [0, 2, 0.5],
        [0, 1, 0.5],
      ],
      left: [0, 0, 0],
    })
  })

  it('leaves the rest of the stop on its own', () => {
    expect(share('sl 194 1', 'tp 210 0.25')).toEqual({
      pairs: [[0, 1, 0.25]],
      left: [0.75, 0],
    })
  })

  it('does not tie together what is not asked for twice', () => {
    // The first target would take the stop of the last quarter with it.
    expect(share('sl 194 0.25', 'tp 210 0.5', 'tp 220 0.25').pairs).toEqual([])
    // A little over is a rounded size.
    expect(share('sl 194 0.50000001', 'tp 210 0.5').pairs).toEqual([])
  })

  it('ties the stop of what is left to the last target', () => {
    expect(share('sl 194 0.5', 'tp 210 0.5', 'tp 220 0.5')).toEqual({
      pairs: [[0, 2, 0.5]],
      left: [0, 0.5, 0],
    })
  })
})
