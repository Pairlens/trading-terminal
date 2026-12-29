// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * From what a person set on screen to the order that is sent.
 *
 * One function per kind of market, and every surface that takes an order goes
 * through them: both tickets, the board's one-click buy, the baskets, the
 * position list, the NFT ticket and the assistant. The surfaces used to build
 * the order by hand, each from memory, and three of them left out that it was
 * paper, or that a futures size counts contracts.
 *
 * An order says all of it: which account, paper or live, and what its size
 * counts. A connector refuses one that does not (`readOrder` in
 * `@pairlens/market-engine/order-request`).
 */
import type {
  OrderExits,
  OrderRequest,
  OrderSide,
  SwapExecution,
} from '@pairlens/market-engine/types'

import type { TradeSource } from '@/lib/analytics-events'
import i18n from '@/lib/i18n'

/** An order on its way through the guarded path. */
export type TerminalOrder = OrderRequest & {
  /** Which surface sent it, for product metrics. Never reaches a connector. */
  analyticsSource?: TradeSource
  /**
   * Coins per futures contract, when the caller knows it. The risk guard's
   * own hint, and never sent on.
   */
  contractSize?: number
}

/** The account an order is for, and whether it trades real money. */
export type OrderAccount = { id: string; mode: 'paper' | 'live' }

type Where = {
  market: string
  pair: string
  side: OrderSide
  source?: TradeSource
}

/** The three order types a ticket offers, with the prices as typed. */
type Typed = {
  type: 'market' | 'limit' | 'stop'
  limitPrice?: string
  stopPrice?: string
}

/** An amount as typed, and the side of the pair it was typed in. */
type Amount = { amount: string; amountIn: 'base' | 'quote' }

/**
 * A stop loss and a take profit that go to the exchange with the order. Only
 * for an order that opens, and only where the exchange takes them
 * (`exitsWay` in `ticket-exits.ts`).
 */
type Protected = { exits?: OrderExits }

const where = ({ market, pair, side, source }: Where) => ({
  market,
  pair,
  side,
  ...(source ? { analyticsSource: source } : {}),
})

/** Money at a price, as an amount of the asset. */
export function baseSizeAt(money: number, price: number): string {
  return (money / price).toFixed(8).replace(/\.?0+$/, '')
}

/** The asset at a price, as an amount of money. */
function quoteSizeAt(size: number, price: number): string {
  return (size * price).toFixed(8).replace(/\.?0+$/, '')
}

const inBase = ({ amount, amountIn }: Amount, price: string | undefined) =>
  amountIn === 'quote' ? baseSizeAt(Number(amount), Number(price)) : amount

/**
 * A stop is a market order that waits at the exchange. The trigger type is the
 * protective one on both sides: it fires when the price moves through it.
 */
const stopAt = (price: string | undefined) => ({
  type: 'market' as const,
  trigger: { triggerPrice: price ?? '', triggerType: 'sl' as const },
})

/** Spot on an exchange, and shares at a broker. */
export function exchangeOrder(
  order: Where &
    Typed &
    Amount &
    Protected & { account: OrderAccount; extendedHours?: boolean },
): TerminalOrder {
  const { type, limitPrice, stopPrice, account } = order
  const common = {
    ...where(order),
    credentialId: account.id,
    mode: account.mode,
    ...(order.exits ? { exits: order.exits } : {}),
  }
  if (type === 'limit') {
    return {
      ...common,
      type,
      // A limit order is for an amount of the asset. Typed in money, it
      // converts at the price it asks for.
      size: inBase(order, limitPrice),
      tgtCcy: 'base_ccy',
      price: limitPrice,
      ...(order.extendedHours ? { extendedHours: true } : {}),
    }
  }
  if (type === 'stop') {
    // Exchanges count the asset behind a trigger, so money converts at the
    // trigger price.
    return {
      ...common,
      ...stopAt(stopPrice),
      size: inBase(order, stopPrice),
      tgtCcy: 'base_ccy',
    }
  }
  return {
    ...common,
    type,
    size: order.amount,
    tgtCcy: order.amountIn === 'base' ? 'base_ccy' : 'quote_ccy',
  }
}

/** A perpetual future. The size is a count of contracts. */
export function perpOrder(
  order: Where &
    Typed &
    Protected & {
      account: OrderAccount
      contracts: string
      reduceOnly: boolean
      /**
       * Only when the user moved the selector. Leverage is a setting of the
       * account at the exchange, and a default of 1 would rewrite it.
       */
      leverage?: number
      /** Only when the exchange published it. Unknown is not 1. */
      contractSize?: number
    },
): TerminalOrder {
  const { type, limitPrice, stopPrice, account, reduceOnly } = order
  return {
    ...where(order),
    credentialId: account.id,
    mode: account.mode,
    size: order.contracts,
    tgtCcy: 'contracts',
    ...(type === 'stop' ? stopAt(stopPrice) : { type }),
    ...(type === 'limit' ? { price: limitPrice } : {}),
    ...(order.exits ? { exits: order.exits } : {}),
    // An order that closes leaves the leverage of the position alone.
    ...(reduceOnly
      ? { reduceOnly: true }
      : order.leverage === undefined
        ? {}
        : { leverage: order.leverage }),
    ...(order.contractSize === undefined
      ? {}
      : { contractSize: order.contractSize }),
  }
}

/** An outcome on a prediction market, in contracts at a price of 0 to 1. */
export function outcomeOrder(
  order: Where & {
    /** A credential, or the wallet that signs. Venues key both the same way. */
    account: OrderAccount
    contracts: string
    type: 'market' | 'limit'
    /** In dollars, for a limit order. */
    price?: number | null
  },
): TerminalOrder {
  return {
    ...where(order),
    credentialId: order.account.id,
    mode: order.account.mode,
    size: order.contracts,
    tgtCcy: 'contracts',
    type: order.type,
    // A limit order without a price is refused further on. It must not become
    // a market order here.
    ...(order.type === 'limit' && order.price != null
      ? { price: String(order.price) }
      : {}),
  }
}

/** A swap from a wallet, or an order that rests on-chain. */
export function swapOrder(
  order: Where &
    Amount & {
      type: 'market' | 'limit'
      walletId: string
      limitPrice?: string
      /**
       * What the pair trades at now, for an amount typed in the token a buy
       * does not spend, or in the money a sell does not.
       */
      lastPrice?: number | null
      slippageBps: number
      swap?: SwapExecution
    },
): TerminalOrder {
  const { type, side, amount, amountIn, lastPrice } = order
  const common = {
    ...where(order),
    walletId: order.walletId,
    mode: 'live' as const,
  }
  if (type === 'limit') {
    return {
      ...common,
      type,
      size: inBase(order, order.limitPrice),
      tgtCcy: 'base_ccy',
      price: order.limitPrice,
    }
  }
  // A swap spends what it is given: the money on a buy, the token on a sell.
  const spends = side === 'buy' ? 'quote' : 'base'
  let size = amount
  if (amountIn !== spends) {
    if (!lastPrice) throw new Error(i18n.t('mobile.trade.noPrice'))
    size =
      side === 'buy'
        ? quoteSizeAt(Number(amount), lastPrice)
        : baseSizeAt(Number(amount), lastPrice)
  }
  return {
    ...common,
    type,
    size,
    tgtCcy: side === 'buy' ? 'quote_ccy' : 'base_ccy',
    slippageBps: order.slippageBps,
    ...(order.swap ? { swap: order.swap } : {}),
  }
}

/** Items of a collection, always with the worst price that is acceptable. */
export function collectionOrder(
  order: Where & {
    type: 'market' | 'limit'
    walletId: string
    items: number
    price: number
    /** Which item a sale names. A buy across the collection names none. */
    tokenId?: string
  },
): TerminalOrder {
  return {
    ...where(order),
    type: order.type,
    size: String(order.items),
    tgtCcy: 'base_ccy',
    price: String(order.price),
    walletId: order.walletId,
    mode: 'live',
    ...(order.tokenId ? { tokenId: order.tokenId } : {}),
  }
}
