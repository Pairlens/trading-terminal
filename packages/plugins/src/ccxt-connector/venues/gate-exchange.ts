// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What ccxt gets wrong on Gate, all of it quiet.
 *
 * **The bulk ticker.** `gate.fetchTickers()` hard-codes `timezone: 'utc0'` on
 * the `/spot/tickers` request, which changes what `change_percentage` MEANS:
 * with that flag Gate reports the change since UTC midnight, not the rolling
 * 24 h. Measured on the same pair in the same second:
 *
 *   (no timezone)      change_percentage = "-1.6"
 *   ?timezone=utc0     change_percentage = "0.03"
 *   ?timezone=all      change_percentage = "-1.6"  (+ change_utc0, change_utc8)
 *
 * `fetchTicker` (singular) sends no timezone, so the bulk snapshot and the live
 * ticker would disagree by whatever the day is doing — the markets scanner would
 * show a Gate row at +0.03 % next to a chart header at -1.59 %. The native
 * connector calls `/spot/tickers` bare and gets the rolling figure, and parity
 * item 29 ("`change24h` is a percent, whatever the venue's native unit") is
 * about the unit; this is about the WINDOW, which no test guards.
 *
 * `timezone: 'all'` is the fix rather than dropping the param: it restores
 * `change_percentage` to the rolling 24 h and merely adds two extra fields that
 * nothing reads. Passing `undefined` would leave ccxt to serialize the key.
 *
 * **How long a stop waits.** Gate cancels a waiting order by itself once its
 * `trigger.expiration` is over, and ccxt sends one day. So a stop loss was gone
 * the next morning, with the position still open and nothing said about it.
 * Gate publishes no upper limit, only that a wait outside its range is refused
 * ("trigger.expiration invalid range"), hence the shorter ones to fall back on.
 * A refused order was never placed, so asking again cannot place it twice.
 *
 * **An exit at market.** Gate lists `put.price` as required whatever the type,
 * and ccxt leaves it out of a sale at market. It goes out with one that is 5%
 * under the trigger, which means nothing on a market order and still sells if
 * Gate ever reads it. A buy is refused: the size of one is money in one version
 * of Gate's own description and coins in the next.
 *
 * The overrides are class FIELDS holding arrow functions rather than methods:
 * `CcxtExchangeLike` models ccxt's surface as properties, and TypeScript refuses
 * to let a method override a base member typed as a property.
 */

import type { CcxtExchangeCtor, CcxtExchangeLike } from '../types'

const DAY_SECONDS = 86_400

/** How long to ask Gate to keep a waiting order, best first. */
export const GATE_WAITS = [30, 7, 1].map((days) => days * DAY_SECONDS)

type WaitingOrder = Record<string, unknown> & {
  trigger?: Record<string, unknown>
}
/** ccxt's own name for `POST /spot/price_orders`, which takes the stops. */
type PriceOrders = {
  privateSpotPostPriceOrders: (
    request: WaitingOrder,
  ) => Promise<Record<string, unknown>>
}

/** How far under its trigger the price of a sale at market is written. */
const ROOM = 0.95

export function withGateQuirks(Base: CcxtExchangeCtor): CcxtExchangeCtor {
  class GateBridge extends Base {
    override fetchTickers = async (
      symbols?: Array<string>,
      params: Record<string, unknown> = {},
    ): ReturnType<CcxtExchangeLike['fetchTickers']> => {
      return await super.fetchTickers(symbols, { timezone: 'all', ...params })
    }

    privateSpotPostPriceOrders = async (request: WaitingOrder) => {
      const send = (Base.prototype as PriceOrders).privateSpotPostPriceOrders
      const ask = async ([expiration, ...shorter]: Array<number>): Promise<
        Record<string, unknown>
      > => {
        try {
          return await send.call(this, {
            ...request,
            trigger: { ...request.trigger, expiration },
          })
        } catch (error) {
          if (shorter.length === 0 || !/expiration/i.test(String(error)))
            throw error
          return ask(shorter)
        }
      }
      return ask(GATE_WAITS)
    }

    override createOrder: NonNullable<CcxtExchangeLike['createOrder']> = async (
      symbol,
      type,
      side,
      amount,
      price,
      params = {},
    ) => {
      const waitsAt = params['stopLossPrice'] ?? params['takeProfitPrice']
      const exit = type === 'market' && waitsAt !== undefined
      if (exit && side === 'buy') {
        throw new Error(
          'Gate.io does not say whether a market buy that waits for a price is sized in coins or in money: give it a limit price',
        )
      }
      return await super.createOrder!(
        symbol,
        type,
        side,
        amount,
        exit ? Number(waitsAt) * ROOM : price,
        params,
      )
    }
  }

  return GateBridge
}
