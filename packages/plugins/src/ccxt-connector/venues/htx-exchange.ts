// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Orders that wait for a price on HTX, which ccxt sends the old way.
 *
 * ccxt places them as `stop-limit` through the ordinary order address. That
 * type has no market version and sets the coins aside from the start, so a
 * trade could have a stop loss or a take profit and never both. HTX's own
 * replacement is `/v2/algo-orders` ("conditional orders"): limit or market,
 * and nothing is set aside until the price is reached. ccxt knows the
 * addresses and has no method for them.
 *
 * Three things differ from an ordinary order there:
 *
 * - The order has no number before it triggers. The client id is the id, so it
 *   is required and it is what cancels.
 * - There is no field for the direction. HTX takes it from where the price is
 *   when the order arrives: a stop loss that is already passed would wait for
 *   the price to come back UP. So that one is refused here, the way Binance
 *   refuses it.
 * - A failure can come back as a 200 with its own `code`, which ccxt lets
 *   through when it does not know the number.
 */

import { stringOf } from '../orders'
import type { CcxtExchangeCtor, CcxtExchangeLike, CcxtRounding } from '../types'

type Row = Record<string, unknown>
type Call = (request: Row) => Promise<Row>

type Htx = CcxtExchangeLike &
  CcxtRounding & {
    fetchAccountIdByType: (type: string) => Promise<string>
    safeSymbol: (
      id: unknown,
      market?: undefined,
      delimiter?: undefined,
      type?: string,
    ) => string
    uuid: () => string
    spotPrivatePostV2AlgoOrders: Call
    spotPrivatePostV2AlgoOrdersCancellation: Call
    spotPrivateGetV2AlgoOrdersOpening: Call
  }

/** Orders per page, which is also the most one account is likely to have. */
const PAGE = 500

export function withHtxAlgoOrders(Base: CcxtExchangeCtor): CcxtExchangeCtor {
  class HtxBridge extends Base {
    override createOrder: NonNullable<CcxtExchangeLike['createOrder']> = async (
      symbol,
      type,
      side,
      amount,
      price,
      params = {},
    ) => {
      const { triggerPrice, operator, clientOrderId } = params
      if (triggerPrice === undefined) {
        return await super.createOrder!(
          symbol,
          type,
          side,
          amount,
          price,
          params,
        )
      }
      const htx = this as unknown as Htx
      const waitsAt = Number(triggerPrice)
      const last = await lastPrice(htx, symbol)
      const passed = operator === 'lte' ? last <= waitsAt : last >= waitsAt
      if (passed) {
        throw new Error(
          `HTX: the price is already past ${waitsAt}, so this order would wait for it to come back`,
        )
      }
      const account = await htx.fetchAccountIdByType('spot')
      if (!account) throw new Error('HTX did not say which account is for spot')
      const id = clientOrderId ?? htx.uuid()
      const response = answered(
        await htx.spotPrivatePostV2AlgoOrders({
          accountId: Number(account),
          symbol: htx.market(symbol)['id'],
          orderSide: side,
          orderType: type,
          // A market buy is an amount of money here, like any market buy on
          // HTX. The coins are worth what they cost when it triggers, and
          // ccxt rounds money by the same step as coins on HTX.
          ...(type === 'market' && side === 'buy'
            ? { orderValue: htx.amountToPrecision(symbol, amount * waitsAt) }
            : { orderSize: htx.amountToPrecision(symbol, amount) }),
          ...(type === 'limit'
            ? { orderPrice: htx.priceToPrecision(symbol, Number(price)) }
            : {}),
          timeInForce: type === 'limit' ? 'gtc' : 'ioc',
          stopPrice: htx.priceToPrecision(symbol, waitsAt),
          clientOrderId: id,
        }),
      )
      return { id: rowOf(response['data'])['clientOrderId'] ?? id }
    }

    override fetchOpenOrders: NonNullable<CcxtExchangeLike['fetchOpenOrders']> =
      async (symbol, since, limit, params = {}) => {
        if (params['trigger'] !== true) {
          return await super.fetchOpenOrders!(symbol, since, limit, params)
        }
        const htx = this as unknown as Htx
        const market = symbol === undefined ? undefined : htx.market(symbol)
        const response = answered(
          await htx.spotPrivateGetV2AlgoOrdersOpening({
            ...(market ? { symbol: market['id'] } : {}),
            limit: PAGE,
          }),
        )
        const rows = Array.isArray(response['data']) ? response['data'] : []
        return rows.map((raw) => waitingOrder(htx, rowOf(raw)))
      }

    override cancelOrder: NonNullable<CcxtExchangeLike['cancelOrder']> = async (
      id,
      symbol,
      params = {},
    ) => {
      // A number is an order placed as `stop-limit` before this, or on HTX's
      // own site: it says it waits for a price and lives with the others.
      if (params['trigger'] !== true || /^\d+$/.test(id)) {
        return await super.cancelOrder!(id, symbol, params)
      }
      const response = answered(
        await (this as unknown as Htx).spotPrivatePostV2AlgoOrdersCancellation({
          clientOrderIds: [id],
        }),
      )
      const { accepted } = rowOf(response['data'])
      if (!Array.isArray(accepted) || !accepted.includes(id)) {
        throw new Error('HTX did not cancel this order')
      }
      return { id }
    }
  }

  return HtxBridge
}

/** HTX's row for a waiting order, in ccxt's words. */
function waitingOrder(htx: Htx, raw: Row): Row {
  return {
    info: raw,
    id: stringOf(raw['clientOrderId']),
    symbol: htx.safeSymbol(raw['symbol'], undefined, undefined, 'spot'),
    type: raw['orderType'],
    side: raw['orderSide'],
    amount: raw['orderSize'],
    filled: 0,
    price: raw['orderType'] === 'limit' ? raw['orderPrice'] : undefined,
    triggerPrice: raw['stopPrice'],
    status: 'open',
    timestamp: raw['orderOrigTime'],
    lastUpdateTimestamp: raw['lastActTime'],
  }
}

/** NaN when there is no answer: a stop loss does not wait for a ticker. */
async function lastPrice(htx: Htx, symbol: string): Promise<number> {
  const ticker = await htx.fetchTicker?.(symbol).catch(() => undefined)
  return Number(ticker?.['last'])
}

function answered(response: Row): Row {
  if (Number(response['code']) !== 200) {
    throw new Error(
      `HTX: ${stringOf(response['message']) || `error ${stringOf(response['code'])}`}`,
    )
  }
  return response
}

function rowOf(value: unknown): Row {
  return value !== null && typeof value === 'object' ? (value as Row) : {}
}
