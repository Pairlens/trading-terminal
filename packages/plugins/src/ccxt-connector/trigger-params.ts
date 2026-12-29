// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { OrderExits, OrderParams } from '@pairlens/market-engine/types'

export type OrderTrigger = NonNullable<OrderParams['trigger']>

/**
 * ccxt's own spelling of a stop loss and a take profit.
 *
 * Never chosen from `exchange.has`. Kraken, Crypto.com, Bitvavo and Kraken
 * Futures read `stopLossPrice` and `takeProfitPrice` and leave
 * `createStopLossOrder` undefined, so asking `has` sent them the generic
 * `triggerPrice`/`stopPrice` instead. Kraken reads neither, and a stop loss
 * went out as a plain market sell. The others turn the generic field into one
 * fixed direction, so either the stop or the target fired the moment it was
 * placed.
 *
 * A venue that needs something else says so in its config. What every venue
 * ends up sending is pinned by `__tests__/order-wire.test.ts`.
 */
export function explicitTriggerParams(
  trigger: OrderTrigger,
): Record<string, unknown> {
  const price = Number(trigger.triggerPrice)
  return trigger.triggerType === 'tp'
    ? { takeProfitPrice: price }
    : { stopLossPrice: price }
}

/** The same two for an order that brings its exits, sold at market. */
export function exitParams({
  stopPrice,
  targetPrice,
}: OrderExits): Record<string, unknown> {
  const at = (price: string) => ({
    triggerPrice: Number(price),
    type: 'market',
  })
  return {
    ...(stopPrice === undefined ? {} : { stopLoss: at(stopPrice) }),
    ...(targetPrice === undefined ? {} : { takeProfit: at(targetPrice) }),
  }
}
