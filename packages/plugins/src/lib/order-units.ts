// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a connector takes an order's size in, by kind of market.
 *
 * Read by `readOrder`, which refuses an order in any other unit.
 */
import type {
  OrderRules,
  OrderShape,
} from '@pairlens/market-engine/order-request'
import type { OrderUnit } from '@pairlens/market-engine/types'

type Units = OrderRules['units']

/**
 * Coins or shares, and money only on a plain market order: a limit order
 * already prices the coins, and an exchange counts coins behind a trigger.
 */
export const spotUnits: Units = ({ type, trigger }) =>
  type === 'market' && !trigger ? ['base_ccy', 'quote_ccy'] : ['base_ccy']

/** A count of contracts, whatever the order. */
export const contractUnits: Units = () => ['contracts']

/**
 * A swap spends what it is given: the priced currency on a buy, the token on a
 * sell. A resting order is sized in the token on both sides.
 */
export const swapUnits: Units = (order: OrderShape): Array<OrderUnit> => [
  swapUnit(order),
]

function swapUnit({ side, type }: OrderShape): OrderUnit {
  return type === 'market' && side === 'buy' ? 'quote_ccy' : 'base_ccy'
}
