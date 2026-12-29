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
import type { WorkflowMarketInfo } from '@pairlens/workflow-engine/step-registry'
import type {
  ConditionalOrderParams,
  OrderExecutor,
  OrderResult,
  WorkflowDSL,
} from '@pairlens/workflow-engine/types'

import type { TradeSource } from '@/lib/analytics-events'
import type { OrderAccount, TerminalOrder } from '@/lib/orders/terminal-order'
import { upsertOrderEvent } from '@/stores/order-events-store'

export type TicketExecutorOptions = {
  placeOrder: (order: TerminalOrder) => Promise<OrderResult>
  latestPrice: () => number | undefined
  /** The venue rests native take-profit and stop-loss orders. */
  triggerOrders: boolean
  /** Those need a limit price, always or on a buy. See MarketAdapterInfo. */
  needsLimit?: boolean | 'buy'
  /** It takes a stop loss and a take profit as one order. */
  brackets?: boolean
  /** The credential on an exchange, the wallet and its swap preset on-chain. */
  account:
    | OrderAccount
    | {
        walletId: string
        slippageBps: number
        swap?: SwapExecution
      }
  /** For product metrics. A plan somebody built, unless said otherwise. */
  source?: TradeSource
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
/**
 * How far past its price a stop loss may sell where it needs a limit. The same
 * 5% Coinbase gives the stop of its own brackets.
 */
const STOP_ROOM = 0.05

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Whether a stop loss at market in this plan goes out with a limit there. */
export function limitsStopLoss(
  plan: Pick<WorkflowDSL, 'steps'>,
  venue: WorkflowMarketInfo,
): boolean {
  return (
    venue['triggerNeedsLimitPrice'] === true &&
    plan.steps.some(
      ({ type, data }) => type === 'stop-loss' && data['orderType'] !== 'limit',
    )
  )
}

/**
 * Which exits have to share an order because they want the same coins.
 *
 * A stop loss and a take profit for all of it want every coin twice. A stop
 * for a quarter beside targets for the rest do not, and must not be tied
 * together: the first target to fill would cancel the stop of what is left.
 * So only what is asked for twice is shared, starting with the pair that is
 * furthest from the price, which is the one still needed at the end.
 */
export function shareCoins(
  exits: Array<ConditionalOrderParams>,
  bought: number,
) {
  // Sizes are cut to eight decimals one by one, so they rarely add up exactly.
  const dust = Math.max(bought * 1e-6, 5e-8)
  const left = exits.map((exit) => Number(exit.size))
  let twice = left.reduce((sum, size) => sum + size, 0) - bought

  const atMarket = (type: 'sl' | 'tp') =>
    exits
      .map((exit, index) => ({ ...exit, index, at: Number(exit.triggerPrice) }))
      .filter(
        (exit) =>
          exit.triggerType === type &&
          exit.side === 'sell' &&
          exit.orderType === 'market',
      )
      .sort((a, b) => (type === 'sl' ? a.at - b.at : b.at - a.at))

  const pairs: Array<{ stop: number; target: number; size: number }> = []
  for (const { index: stop } of atMarket('sl')) {
    for (const { index: target } of atMarket('tp')) {
      const size = Math.min(left[stop], left[target], twice)
      if (size <= dust) continue
      pairs.push({ stop, target, size })
      left[stop] -= size
      left[target] -= size
      twice -= size
    }
  }
  return { pairs, left, dust }
}

export function createTicketExecutor({
  placeOrder,
  latestPrice,
  triggerOrders,
  needsLimit = false,
  brackets = false,
  account,
  source = 'workflow',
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
    analyticsSource: source,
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
      // price (market or limit execution). Where one at market needs a limit
      // price, a stop loss gets one with room to sell, and a take profit is
      // the limit order below: that one already waits at the target.
      const { triggerPrice, triggerType, side } = params
      const limited =
        params.orderType === 'market' &&
        (needsLimit === true || needsLimit === side)
      if (triggerOrders && !(limited && triggerType === 'tp')) {
        const room = side === 'sell' ? 1 - STOP_ROOM : 1 + STOP_ROOM
        const limitPrice = limited
          ? String(Number(triggerPrice) * room)
          : params.limitPrice
        const type = limited ? 'limit' : params.orderType
        return placeOrder({
          market: params.market,
          pair: params.pair,
          side,
          type,
          size: params.size,
          ...sizedIn('base_ccy'),
          price: type === 'limit' ? limitPrice : undefined,
          trigger: { triggerPrice, triggerType },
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
      if (triggerType === 'sl') {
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
        price: params.limitPrice ?? triggerPrice,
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

  const placeConditionalOrder = withExits(executor.placeConditionalOrder)

  /** For a venue that would refuse a second exit on the same coins. */
  const placeExits: OrderExecutor['placeExits'] = async (exits, bought) => {
    const { pairs, left, dust } = shareCoins(exits, Number(bought))
    const answers = exits.map((): Array<OrderResult> => [])

    for (const { stop, target, size } of pairs) {
      const { market, pair, triggerPrice: stopPrice } = exits[stop]
      const targetPrice = exits[target].triggerPrice
      const order = { side: 'sell', size: size.toFixed(8), reduceOnly: true }
      const both = await orRefusal(
        placeExit(order, (sell) =>
          placeOrder({
            market,
            pair,
            side: 'sell',
            type: 'market',
            size: sell,
            ...sizedIn('base_ccy'),
            bracket: { stopPrice, targetPrice },
            ...identity,
          }),
        ),
      )
      answers[target].push(both)
      if (both.success) answers[stop].push(both)
      // Refused together, for example because the price is already past the
      // target. The stop goes on its own rather than not at all.
      else left[stop] += size
    }

    // The stops first: what comes after them may find no coins left.
    const stopsFirst = [...exits.keys()].sort(
      (a, b) =>
        Number(exits[a].triggerType === 'tp') -
        Number(exits[b].triggerType === 'tp'),
    )
    for (const index of stopsFirst) {
      if (left[index] <= dust && answers[index].length > 0) continue
      const size = left[index].toFixed(8)
      answers[index].push(
        await orRefusal(placeConditionalOrder({ ...exits[index], size })),
      )
    }
    return answers.map(
      (sent) => sent.find((answer) => !answer.success) ?? sent[0],
    )
  }

  return {
    ...executor,
    placeMarketOrder: withExits(executor.placeMarketOrder),
    placeLimitOrder: withExits(executor.placeLimitOrder),
    placeConditionalOrder,
    ...(brackets && !perp ? { placeExits } : {}),
  }
}

/** One exit that throws must not take the answers of the others with it. */
async function orRefusal(sent: Promise<OrderResult>): Promise<OrderResult> {
  try {
    return await sent
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}
