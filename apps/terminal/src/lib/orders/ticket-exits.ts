// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The take profit and the stop loss in the order ticket: how they reach the
 * exchange, whether they stand on the right side, and what they come to.
 *
 * An exchange that takes them along with the order gets them in it, and keeps
 * them until the order fills. Elsewhere Pairlens places them itself right after
 * a market order. It cannot do that for an order that may fill tomorrow, with
 * the app closed, so the ticket stops there rather than let somebody believe
 * that they are protected.
 */
import { areExitsAround } from '@pairlens/market-engine/order-request'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type { OrderExits, OrderSide } from '@pairlens/market-engine/types'
import type {
  WorkflowDSL,
  WorkflowExecutionResult,
} from '@pairlens/workflow-engine/types'

/** As typed. Empty where there is none. */
export type TicketExits = { target: string; stop: string }

export const NO_EXITS: TicketExits = { target: '', stop: '' }

export type ExitsWay =
  /** Along with the order. The exchange places them once it has filled. */
  | 'together'
  /** Pairlens places them, right after a market order. */
  | 'after'
  /** They could go after a market order, and this one is not. */
  | 'market-only'
  | 'never'

type Venue = Pick<
  MarketAdapterInfo,
  'assetClasses' | 'exitsOnOrder' | 'triggerOrders' | 'walletChain'
>

/** `amountIn` is what somebody typed: coins, or the money to spend. */
export function exitsWay(
  venue: Venue,
  type: 'market' | 'limit',
  amountIn: 'base' | 'quote',
): ExitsWay {
  const { exitsOnOrder: takes } = venue
  if (
    takes === true ||
    (takes && type === 'limit') ||
    (takes === 'limit-or-money' && amountIn === 'quote')
  ) {
    return 'together'
  }
  // A broker sets the shares aside for the first of the two and refuses the
  // other, and a chain has no stop loss.
  const takesBoth =
    venue.triggerOrders === true &&
    venue.walletChain == null &&
    !venue.assetClasses.includes('stocks')
  if (!takesBoth) return 'never'
  return type === 'market' ? 'after' : 'market-only'
}

export const hasExits = ({ target, stop }: TicketExits): boolean =>
  target !== '' || stop !== ''

export const orderExits = ({ target, stop }: TicketExits): OrderExits => ({
  ...(stop === '' ? {} : { stopPrice: stop }),
  ...(target === '' ? {} : { targetPrice: target }),
})

/** Each one against the price of the order, and against the other. */
export function wrongExits(
  { target, stop }: TicketExits,
  side: OrderSide,
  price: number | null,
): { target: boolean; stop: boolean } {
  const fits = (exits: OrderExits) => areExitsAround(exits, side, price)
  const isPrice = (typed: string) => Number(typed) > 0
  return {
    target:
      target !== '' && !(isPrice(target) && fits({ targetPrice: target })),
    stop:
      stop !== '' &&
      !(
        isPrice(stop) &&
        fits({ stopPrice: stop }) &&
        // Without a price to measure from, the two still have an order.
        (price !== null || target === '' || fits(orderExits({ target, stop })))
      ),
  }
}

/** What the trade wins or loses at a price, in the quote. Fees not counted. */
export function resultAt(
  exit: string,
  side: OrderSide,
  price: number | null,
  coins: number,
): number | null {
  if (exit === '' || price === null || !(coins > 0)) return null
  const moved = Number(exit) - price
  const won = (side === 'buy' ? moved : -moved) * coins
  return Number.isFinite(won) ? won : null
}

const ORDER_STEP = 'order'

/**
 * The same three orders as a plan, for an exchange that does not take them in
 * one. The stop loss stands first: it is the one that must not be missing.
 */
export function exitsPlan(
  { target, stop }: TicketExits,
  name: string,
  now = Date.now(),
): WorkflowDSL {
  const exit = (type: 'stop-loss' | 'take-profit', price: string) => ({
    id: type,
    type,
    position: { x: 0, y: 0 },
    data: {
      triggerMode: 'absolute',
      triggerValue: Number(price),
      sizePercent: 100,
      orderType: 'market',
    },
  })
  const exits = [
    ...(stop === '' ? [] : [exit('stop-loss', stop)]),
    ...(target === '' ? [] : [exit('take-profit', target)]),
  ]
  return {
    version: 1,
    id: 'ticket-exits',
    name,
    steps: [
      { id: 'trigger', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
      {
        id: ORDER_STEP,
        type: 'market-order',
        position: { x: 0, y: 0 },
        data: { side: 'inherit', sizeMode: 'percent', size: 100 },
      },
      ...exits,
    ],
    edges: [
      { id: 'trigger-order', source: 'trigger', target: ORDER_STEP },
      ...exits.map(({ id }) => ({
        id: `order-${id}`,
        source: ORDER_STEP,
        target: id,
      })),
    ],
    createdAt: now,
    updatedAt: now,
  }
}

/** Whether the order of such a plan went out, whatever its exits did. */
export const sentOrder = ({
  results,
}: Pick<WorkflowExecutionResult, 'results'>): boolean =>
  results.some(
    ({ stepId, status }) => stepId === ORDER_STEP && status === 'executed',
  )
