// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the orders of a run say: how much, which way, and whether they may open.
 *
 * The executor answers like the connectors do, with an order id and nothing
 * else. A fake that also reports a fill hides every size below, because the
 * engine then works from the fill and never from what was typed.
 */
import { beforeEach, describe, expect, it } from 'bun:test'

import { executeWorkflow } from '../executor'
import { clearRegistry, registerStepTypes } from '../step-registry'
import { getCoreStepTypes } from '../core-steps'
import type { OrderExecutor, OrderSide } from '../types'

beforeEach(() => {
  clearRegistry()
  registerStepTypes(getCoreStepTypes())
})

type Step = [id: string, type: string, data: Record<string, unknown>]
type Sent = {
  type: string
  side: string
  size: number
  tgtCcy: string
  at: number | undefined
  reduceOnly: boolean
}

const market = (over: Record<string, unknown> = {}): Step => [
  'market',
  'market-order',
  { side: 'inherit', sizeMode: 'percent', size: 100, ...over },
]
const exit = (type: 'take-profit' | 'stop-loss', percent: number): Step => [
  type,
  type,
  {
    triggerMode: 'percent',
    triggerValue: percent,
    sizePercent: 100,
    orderType: 'market',
  },
]

/**
 * Runs the steps one after another at a price of 200, or at the price the
 * market has moved to by each step. The last one stays.
 */
async function run(
  steps: Array<Step>,
  ticket: {
    side?: OrderSide
    amount?: string
    quote?: boolean
    prices?: Array<number>
  } = {},
): Promise<Array<Sent>> {
  const prices = [...(ticket.prices ?? [200])]
  const sent: Array<Sent> = []
  const take =
    (type: string): OrderExecutor['placeConditionalOrder'] =>
    async (o: Record<string, unknown>) => {
      const at = o['triggerPrice'] ?? o['price']
      sent.push({
        type: String(o['triggerType'] ?? type),
        side: String(o['side']),
        size: Number(o['size']),
        tgtCcy: String(o['tgtCcy'] ?? 'base_ccy'),
        at: at === undefined ? undefined : Number(at),
        reduceOnly: o['reduceOnly'] === true,
      })
      return { success: true, orderId: `o${sent.length}` }
    }
  const all: Array<Step> = [['trigger', 'trigger', {}], ...steps]
  const result = await executeWorkflow(
    {
      version: 1,
      id: 'wf',
      name: 'wf',
      createdAt: 0,
      updatedAt: 0,
      steps: all.map(([id, type, data], i) => ({
        id: `${id}${i}`,
        type,
        data,
        position: { x: 0, y: 0 },
      })),
      edges: all.slice(1).map(([id], i) => ({
        id: `e${i}`,
        source: `${all[i][0]}${i}`,
        target: `${id}${i + 1}`,
      })),
    },
    {
      workflowId: 'wf',
      market: 'binance',
      pair: 'SOL-USDT',
      side: ticket.side ?? 'buy',
      amount: ticket.amount ?? '100',
      tgtCcy: ticket.quote === false ? 'base_ccy' : 'quote_ccy',
      mode: 'live',
    },
    {
      placeMarketOrder: take('market') as OrderExecutor['placeMarketOrder'],
      placeLimitOrder: take('limit') as OrderExecutor['placeLimitOrder'],
      placeConditionalOrder: take('conditional'),
      getCurrentPrice: async () =>
        prices.length > 1 ? prices.shift()! : prices[0],
    },
  )
  expect(result.status).toBe('completed')
  return sent
}

describe('an amount typed in money', () => {
  it('goes out as money on the market order and as coins on its exits', async () => {
    const [entry, stop, target] = await run([
      market(),
      exit('stop-loss', 3),
      exit('take-profit', 5),
    ])
    expect(entry).toMatchObject({ size: 100, tgtCcy: 'quote_ccy' })
    // 100 USDT at 200 is half a coin. It used to be 100 coins.
    expect(stop).toMatchObject({ size: 0.5, tgtCcy: 'base_ccy', side: 'sell' })
    expect(target).toMatchObject({ size: 0.5, side: 'sell' })
  })

  it('buys coins at the limit price', async () => {
    const [order] = await run([
      [
        'rung',
        'limit-order',
        {
          side: 'inherit',
          sizeMode: 'percent',
          size: 50,
          priceMode: 'absolute',
          priceValue: 100,
        },
      ],
    ])
    expect(order).toMatchObject({ size: 0.5, at: 100 })
  })

  it('closes the coins that were bought with a market order', async () => {
    const [, out] = await run([market(), market({ side: 'opposite' })])
    expect(out).toMatchObject({ size: 0.5, tgtCcy: 'base_ccy', side: 'sell' })
  })

  it('leaves coins and fixed amounts alone', async () => {
    const coins = await run([market(), exit('stop-loss', 3)], {
      amount: '2',
      quote: false,
    })
    expect(coins.map((o) => o.size)).toEqual([2, 2])
    const fixed = await run([
      market({ sizeMode: 'absolute', size: 3 }),
      exit('stop-loss', 3),
    ])
    expect(fixed.map((o) => [o.size, o.tgtCcy])).toEqual([
      [3, 'base_ccy'],
      [3, 'base_ccy'],
    ])
  })
})

describe('an exit', () => {
  it('closes what the entry sent, not what the ticket says', async () => {
    const [, stop] = await run([market({ size: 50 }), exit('stop-loss', 3)], {
      amount: '10',
      quote: false,
    })
    expect(stop.size).toBe(5)
  })

  it('may only close, and an entry may open', async () => {
    const sent = await run([
      market(),
      exit('take-profit', 5),
      exit('stop-loss', 3),
      market({ side: 'opposite' }),
    ])
    expect(sent.map((o) => o.reduceOnly)).toEqual([false, true, true, true])
  })

  it('follows the order that opened when it disagrees with the ticket', async () => {
    const [entry, stop, target] = await run(
      [market({ side: 'buy' }), exit('stop-loss', 3), exit('take-profit', 5)],
      { side: 'sell' },
    )
    expect(entry.side).toBe('buy')
    expect([stop.side, stop.at]).toEqual(['sell', 194])
    expect([target.side, target.at]).toEqual(['sell', 210])
  })

  it('measures from the price the entry went out at, not the start of the run', async () => {
    // The run starts at 100, and by the time the entry goes out it is 90. A
    // stop measured from 100 would sit above the market and fire at once.
    const [, stop, target] = await run(
      [market(), exit('stop-loss', 2), exit('take-profit', 10)],
      { prices: [100, 90, 91] },
    )
    expect(stop.at).toBeCloseTo(88.2, 6)
    expect(stop.size).toBeCloseTo(100 / 90, 6)
    expect(target.at).toBeCloseTo(99, 6)
  })

  it('works from the market order when a limit order rests in between', async () => {
    const [, , stop] = await run(
      [
        market({ size: 50 }),
        [
          'rung',
          'limit-order',
          {
            side: 'inherit',
            sizeMode: 'percent',
            size: 10,
            priceMode: 'offset-percent',
            priceValue: -1,
          },
        ],
        exit('stop-loss', 3),
      ],
      { amount: '10', quote: false },
    )
    expect(stop.size).toBe(5)
  })
})
