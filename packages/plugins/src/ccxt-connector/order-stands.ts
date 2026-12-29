// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a waiting order is, where ccxt's reading of it does not say.
 *
 * ccxt writes a stop loss and a take profit on the order they belong to, and
 * those two prices are also how a stop loss of its own is recognised. So:
 *
 * - **OKX, ByBit.** A limit order that carries its exits for later looked like
 *   a stop loss. Cancelling it asked the exchange's list of stops for an order
 *   that was never there, and it stayed open.
 * - **Binance.** The take profit of a pair is an ordinary limit order to ccxt.
 *   Cancelling it cancels the stop loss as well, and whoever does it should
 *   know.
 */

/**
 * `plain`: it waits at its own price and only carries exits, so it is no
 * trigger order. `paired`: it has no trigger price and is one half of a pair
 * with a stop loss, which goes when it goes.
 */
export type OrderStands = 'plain' | 'paired' | null

type Row = Record<string, unknown>

const infoOf = (raw: Row): Row => (raw['info'] as Row | null | undefined) ?? raw

/** What OKX keeps on the list of its own for orders that wait for a price. */
const OKX_ALGO = new Set([
  'chase',
  'conditional',
  'iceberg',
  'move_order_stop',
  'oco',
  'trigger',
  'twap',
])

export function okxOrderStands(raw: Row): OrderStands {
  const type = infoOf(raw)['ordType']
  return typeof type === 'string' && type !== '' && !OKX_ALGO.has(type)
    ? 'plain'
    : null
}

export function bybitOrderStands(raw: Row): OrderStands {
  const info = infoOf(raw)
  const stop = info['stopOrderType']
  const isStop = typeof stop === 'string' && stop !== '' && stop !== 'UNKNOWN'
  return !isStop && !(Number(info['triggerPrice']) > 0) ? 'plain' : null
}

export function binanceOrderStands(raw: Row): OrderStands {
  const info = infoOf(raw)
  // `orderListId` when asked for, `g` when it is pushed. -1 is no list.
  const list = Number(info['orderListId'] ?? info['g'] ?? -1)
  return list >= 0 && !(Number(raw['triggerPrice']) > 0) ? 'paired' : null
}
