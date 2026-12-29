// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Coinbase's bracket: a take profit and a stop loss as one order.
 *
 * Coinbase sets the coins aside for the first exit and refuses a second on the
 * same coins, so the two go out together. The target waits as a limit order.
 * When the stop price is reached first, Coinbase sells with a limit 5% under
 * it. As soon as one side fills, the other is switched off.
 *
 * ccxt neither sends it nor knows it when it comes back: the order arrived in
 * the list without a size or a price. Its own configuration goes through
 * `createOrder` as it is, and on the way back it is read as the stop limit it
 * resembles, with the target as the limit price.
 *
 * And an order keeps its own id. ccxt drops the `clientOrderId` it is given and
 * makes one that starts with `ccxt-`, which put ccxt's name on every order here
 * and left nothing to stop one from being placed twice: Coinbase answers a
 * second order with the same id with the first one. A preview takes no id.
 */

import type {
  CcxtBracket,
  CcxtExchangeCtor,
  CcxtExchangeLike,
  CcxtRounding,
} from '../types'

type Row = Record<string, unknown>

export async function placeCoinbaseBracket(
  exchange: CcxtExchangeLike,
  { symbol, amount, stopPrice, targetPrice, params }: CcxtBracket,
): Promise<Row> {
  const coinbase = exchange as CcxtExchangeLike & CcxtRounding
  return await coinbase.createOrder!(
    symbol,
    'limit',
    'sell',
    amount,
    targetPrice,
    {
      ...params,
      order_configuration: {
        trigger_bracket_gtc: {
          base_size: coinbase.amountToPrecision(symbol, amount),
          limit_price: coinbase.priceToPrecision(symbol, targetPrice),
          stop_trigger_price: coinbase.priceToPrecision(symbol, stopPrice),
        },
      },
    },
  )
}

type Parses = { parseOrder: (order: Row, market?: unknown) => Row }

export function withCoinbaseQuirks(Base: CcxtExchangeCtor): CcxtExchangeCtor {
  class CoinbaseBridge extends (Base as new (
    config: Record<string, unknown>,
  ) => CcxtExchangeLike & Parses) {
    // A field, like every override here: ccxt's surface is typed as properties.
    override createOrder: NonNullable<CcxtExchangeLike['createOrder']> = async (
      symbol,
      type,
      side,
      amount,
      price,
      params = {},
    ) => {
      const { clientOrderId, ...rest } = params
      const named = clientOrderId !== undefined && rest['preview'] !== true
      return await super.createOrder!(symbol, type, side, amount, price, {
        ...rest,
        ...(named ? { client_order_id: clientOrderId } : {}),
      })
    }

    override parseOrder = (order: Row, market?: unknown): Row => {
      const bracket = bracketOf(order)
      if (!bracket) return super.parseOrder(order, market)
      const known = {
        ...order,
        order_configuration: {
          stop_limit_stop_limit_gtc: {
            base_size: bracket['base_size'],
            limit_price: bracket['limit_price'],
            stop_price: bracket['stop_trigger_price'],
          },
        },
      }
      return { ...super.parseOrder(known, market), info: order }
    }
  }

  return CoinbaseBridge
}

function bracketOf(order: Row): Row | undefined {
  const configuration = order['order_configuration'] as Row | null | undefined
  return (configuration?.['trigger_bracket_gtc'] ??
    configuration?.['trigger_bracket_gtd']) as Row | undefined
}
