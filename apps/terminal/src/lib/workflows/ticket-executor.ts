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
import type { OrderUnit, SwapExecution } from '@pairlens/market-engine/types'
import type {
  OrderExecutor,
  OrderResult,
} from '@pairlens/workflow-engine/types'

import type { OrderAccount, TerminalOrder } from '@/lib/orders/terminal-order'
import { upsertOrderEvent } from '@/stores/order-events-store'

export type TicketExecutorOptions = {
  placeOrder: (order: TerminalOrder) => Promise<OrderResult>
  latestPrice: () => number | undefined
  /** The venue rests native take-profit and stop-loss orders. */
  triggerOrders: boolean
  /** The credential on an exchange, the wallet and its swap preset on-chain. */
  account:
    | OrderAccount
    | {
        walletId: string
        slippageBps: number
        swap?: SwapExecution
      }
  /** Set on a perpetual: what the ticket's futures controls say. */
  perp?: { reduceOnly: boolean; leverage?: number }
  /**
   * Coins of the pair the account can sell right now, or null when that is not
   * known. Left out on a perpetual, where an exit closes a position.
   */
  heldCoins?: () => Promise<number | null>
  /** Between two looks at the balance, for a venue that books a buy late. */
  settleMs?: number
}

/** More than this short of the size, and it is not a fee or a price move. */
const FEE_TOLERANCE = 0.95
const SETTLE_TRIES = 4
/** A stop loss does not wait longer than this for a balance. */
const HELD_TIMEOUT_MS = 3_000

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function createTicketExecutor({
  placeOrder,
  latestPrice,
  triggerOrders,
  account,
  perp,
  heldCoins,
  settleMs = 500,
}: TicketExecutorOptions): OrderExecutor {
  const wallet = 'walletId' in account
  // What every order in the run carries. A wallet is always live.
  const identity = {
    ...('walletId' in account
      ? { walletId: account.walletId, mode: 'live' as const }
      : { credentialId: account.id, mode: account.mode }),
    analyticsSource: 'workflow' as const,
  }
  // How a swap is executed is a setting of a swap, and not of an order that
  // rests on-chain.
  const swapTerms =
    'walletId' in account
      ? {
          slippageBps: account.slippageBps,
          ...(account.swap ? { swap: account.swap } : {}),
        }
      : {}
  // A perp counts contracts, whatever the engine calls the ticket's amount.
  const sizedIn = (unit: OrderUnit) =>
    perp ? { tgtCcy: 'contracts' as const } : { tgtCcy: unit }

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

  /**
   * How much of an exit there is to sell. Most venues take the fee out of the
   * coins that were bought, so 100 USDT buys a little under 100 USDT of them,
   * and an exit for all of it is refused for want of that little.
   */
  const sellable = async (size: string): Promise<string> => {
    const wanted = Number(size)
    for (let tries = 0; heldCoins && tries < SETTLE_TRIES; tries++) {
      if (tries > 0) await pause(settleMs)
      const held = await Promise.race([
        heldCoins().catch(() => null),
        pause(HELD_TIMEOUT_MS).then(() => null),
      ])
      if (held === null || held >= wanted) return size
      if (held >= wanted * FEE_TOLERANCE) {
        return (Math.floor(held * 1e8) / 1e8).toFixed(8)
      }
    }
    // Something else holds the coins. The venue's own refusal says so.
    return size
  }

  // One exit at a time: each looks at what the one before it left, and they
  // reach the venue in the order the plan has them, the stop loss first.
  let exits: Promise<unknown> = Promise.resolve()
  const placeExit = (
    order: { side: string; size: string; reduceOnly?: boolean },
    place: (size: string) => Promise<OrderResult>,
  ): Promise<OrderResult> => {
    if (!order.reduceOnly || order.side !== 'sell' || !heldCoins) {
      return place(order.size)
    }
    const sent = exits.then(async () => place(await sellable(order.size)))
    exits = sent.catch(() => undefined)
    return sent
  }

  const executor: OrderExecutor = {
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
        ...sizedIn(
          wallet
            ? params.side === 'buy'
              ? 'quote_ccy'
              : 'base_ccy'
            : (params.tgtCcy ?? 'base_ccy'),
        ),
        ...perpTerms(params),
        ...swapTerms,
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
        ...sizedIn('base_ccy'),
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
          ...sizedIn('base_ccy'),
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
        ...sizedIn('base_ccy'),
        price: params.limitPrice ?? params.triggerPrice,
        ...perpTerms(params),
        ...identity,
      })
    },
    getCurrentPrice: async () => latestPrice() ?? 0,
  }

  const withExits =
    <T extends { side: string; size: string; reduceOnly?: boolean }>(
      place: (params: T) => Promise<OrderResult>,
    ) =>
    (params: T) =>
      placeExit(params, (size) => place({ ...params, size }))

  return {
    ...executor,
    placeMarketOrder: withExits(executor.placeMarketOrder),
    placeLimitOrder: withExits(executor.placeLimitOrder),
    placeConditionalOrder: withExits(executor.placeConditionalOrder),
  }
}
