// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How a workflow started from the order ticket places its orders.
 *
 * Outside the ticket component so a test can run a whole workflow and read the
 * orders that come out of it. What the ticket shows has to be on them: a
 * reduce-only switch or a leverage that stops here is an order the user did
 * not ask for.
 */
import type {
  OrderExecutor,
  OrderResult,
} from '@pairlens/workflow-engine/types'

import { upsertOrderEvent } from '@/stores/order-events-store'

export type TicketExecutorOptions = {
  placeOrder: (params: Record<string, unknown>) => Promise<OrderResult>
  latestPrice: () => number | undefined
  /** The venue rests native take-profit and stop-loss orders. */
  triggerOrders: boolean
  /** The credential on an exchange, the wallet and its swap preset on-chain. */
  account:
    | { credentialId: string }
    | {
        walletId: string
        slippageBps: number
        swap?: Record<string, unknown>
      }
  /** Set on a perpetual: what the ticket's futures controls say. */
  perp?: { reduceOnly: boolean; leverage?: number }
}

export function createTicketExecutor({
  placeOrder,
  latestPrice,
  triggerOrders,
  account,
  perp,
}: TicketExecutorOptions): OrderExecutor {
  const wallet = 'walletId' in account
  // What every order in the run carries. A swap leg also carries the execution
  // preset, because it is a swap like any other the ticket sends.
  const identity: Record<string, unknown> = {
    ...account,
    ...(wallet ? { mode: 'live' } : {}),
    analyticsSource: 'workflow',
  }

  /**
   * An exit is always reduce-only: a take profit and a stop loss both rest at
   * the exchange, and the one left over after the other filled would open the
   * opposite position. Leverage goes on the orders that open and never on one
   * that closes, the same as a plain order from the ticket.
   */
  const perpTerms = (order: { reduceOnly?: boolean }) => {
    if (!perp) return {}
    if (perp.reduceOnly || order.reduceOnly) return { reduceOnly: true }
    return perp.leverage === undefined ? {} : { leverage: perp.leverage }
  }

  return {
    placeMarketOrder: async (params) => {
      let size = params.size
      if (wallet) {
        // A swap's size is the INPUT token. The engine sizes in the ticket's
        // currency, so a base-denominated buy or a quote-denominated sell
        // converts at the live price first, exactly as a plain swap from the
        // ticket does.
        const px = latestPrice()
        const ccy = params.tgtCcy ?? 'base_ccy'
        if (params.side === 'buy' && ccy === 'base_ccy') {
          if (!px) throw new Error('No live price to convert base amount')
          size = (Number(params.size) * px).toFixed(8)
        } else if (params.side === 'sell' && ccy === 'quote_ccy') {
          if (!px) throw new Error('No live price to convert quote amount')
          size = (Number(params.size) / px).toFixed(8)
        }
      }
      const r = await placeOrder({
        market: params.market,
        pair: params.pair,
        side: params.side,
        type: 'market',
        size,
        // A perp size is a contract count, with no second leg to name.
        ...(wallet || perp ? {} : { tgtCcy: params.tgtCcy ?? 'base_ccy' }),
        ...perpTerms(params),
        ...identity,
      })
      if (wallet && r.success) {
        // A swap fills atomically and no order stream echoes it back, so the
        // run journals its own leg the way a plain swap does.
        const px = latestPrice() ?? 0
        const baseFill =
          params.side === 'buy'
            ? px > 0
              ? Number(size) / px
              : 0
            : Number(size)
        upsertOrderEvent({
          orderId: r.orderId ?? crypto.randomUUID(),
          market: params.market,
          pair: params.pair,
          side: params.side,
          type: 'market',
          size: baseFill.toFixed(8),
          price: String(px),
          fillSize: baseFill.toFixed(8),
          avgPrice: String(px),
          mode: 'live',
          status: 'filled',
          fee: '0',
          feeCcy: '',
          ts: Date.now(),
        })
      }
      return r
    },
    placeLimitOrder: (params) =>
      placeOrder({
        market: params.market,
        pair: params.pair,
        side: params.side,
        type: 'limit',
        size: params.size,
        price: params.price,
        ...perpTerms(params),
        ...identity,
      }),
    placeConditionalOrder: async (params) => {
      // Connectors advertising triggerOrders place a real exchange-native
      // trigger order that rests on the venue and activates at the trigger
      // price (market or limit execution).
      if (triggerOrders) {
        return placeOrder({
          market: params.market,
          pair: params.pair,
          side: params.side,
          type: params.orderType,
          size: params.size,
          price: params.orderType === 'limit' ? params.limitPrice : undefined,
          trigger: {
            triggerPrice: params.triggerPrice,
            triggerType: params.triggerType,
          },
          ...perpTerms(params),
          ...identity,
        })
      }

      // Fallback for venues without native trigger orders. A take-profit is
      // safely representable as a resting limit order (exit price is on the
      // far side of the market, so it rests until the trigger level trades). A
      // stop-loss is NOT: a limit at a below-market trigger fills immediately
      // at market price, which is the opposite of what the user asked for.
      // Fail it loudly instead of silently placing the wrong order.
      if (params.triggerType === 'sl') {
        return {
          success: false,
          error:
            'Stop-loss needs exchange-native trigger orders, which this connector does not support. No order was placed',
        }
      }
      return placeOrder({
        market: params.market,
        pair: params.pair,
        side: params.side,
        type: 'limit',
        size: params.size,
        price: params.limitPrice ?? params.triggerPrice,
        ...perpTerms(params),
        ...identity,
      })
    },
    getCurrentPrice: async () => latestPrice() ?? 0,
  }
}
