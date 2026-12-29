// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * An order leaves as it was asked for or not at all, so a price with one digit
 * too many is refused. Whoever would rather have it rounded does that here,
 * before the order, and can show it to the person it belongs to.
 */

import {
  decimal,
  fitPrice as fit,
  multiply,
  readDecimal,
  toStep,
  writeDecimal,
} from './core/decimal'
import { coins } from './core/order-keeper'
import type { Rounding } from './core/decimal'
import type { Market, OrderSize } from './types'

export type { Rounding }

/** The price next to this one that the market takes. */
export function fitPrice(
  market: Market,
  price: string,
  how: Rounding = 'near',
): string {
  const read = readDecimal(price)
  // What is no number stays as it is, for the order to be refused with it.
  return read ? writeDecimal(fit(read, market.price, how)) : price
}

/** So many contracts of a market, in coins. */
export const contractsInCoins = (market: Market, contracts: string): string =>
  coins(contracts, market)

/**
 * The largest size up to this one that the market takes, in the same unit. '0'
 * when it is less than the smallest step. Money stays as it is.
 */
export function fitSize(market: Market, size: OrderSize): OrderSize {
  if ('money' in size) return size
  const isCoins = 'coins' in size
  const read = readDecimal(isCoins ? size.coins : size.contracts)
  if (!read) return size
  const step = decimal(market.size.step)
  const text = writeDecimal(
    toStep(
      read,
      isCoins ? multiply(step, decimal(market.contractSize)) : step,
      'down',
    ),
  )
  return isCoins ? { coins: text } : { contracts: text }
}
