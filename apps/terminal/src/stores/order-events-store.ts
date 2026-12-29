// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Global in-memory store for order events from the exchange.
 * Module-scoped — survives component unmount/remount (navigation).
 *
 * The single source of truth is the exchange: REST backfill on mount +
 * private WS for real-time updates. No local/optimistic submissions.
 */

/** Who holds an order: an exchange account or a wallet, by its id. */
export type OrderAccount = { credentialId: string } | { walletId: string }

export type OrderEvent = {
  orderId: string
  market: string
  pair: string
  side: string
  type: string
  size: string
  price: string
  fillSize: string
  avgPrice: string
  mode: 'paper' | 'live'
  status: 'live' | 'partially_filled' | 'filled' | 'cancelled' | 'failed'
  fee: string
  feeCcy: string
  ts: number
  /** Resting trigger (TP/SL) order — cancel routes to the venue's
   * trigger-order endpoint. */
  triggerOrder?: boolean
  /** Trigger price for trigger orders (display). */
  triggerPrice?: string
  /** A take profit whose cancel takes the stop loss with it. */
  pairedWithStop?: boolean
  /** Two accounts on one exchange each hold their own orders, and only the one
   * that holds an order can cancel it. */
  account?: OrderAccount
}

type Listener = () => void

const ordersMap = new Map<string, OrderEvent>()
let snapshot: Array<OrderEvent> = []
const listeners = new Set<Listener>()

function rebuildSnapshot(): void {
  snapshot = Array.from(ordersMap.values()).sort((a, b) => b.ts - a.ts)
  for (const l of listeners) l()
}

/** Upsert an order event from the exchange (REST backfill or WS update). */
export function upsertOrderEvent(event: OrderEvent): void {
  const account = event.account ?? ordersMap.get(event.orderId)?.account
  ordersMap.set(event.orderId, account ? { ...event, account } : event)
  rebuildSnapshot()
}

/**
 * What cancels an order: its id, the account that holds it, and whether it is a
 * trigger order, which some venues cancel somewhere else.
 *
 * An order cancelled without its account goes to the first one on that venue.
 * With a paper and a live account, or two of either, that is often the wrong
 * one, and the order stays open.
 */
export function cancelParams(
  orderId: string,
  pair: string,
): Record<string, unknown> {
  const event = ordersMap.get(orderId)
  return {
    action: 'cancel',
    orderId,
    pair,
    ...event?.account,
    ...(event?.triggerOrder ? { trigger: true } : {}),
  }
}

/** Get all order events (newest first). For useSyncExternalStore. */
export function getOrderEvents(): Array<OrderEvent> {
  return snapshot
}

/** Subscribe to changes. For useSyncExternalStore. */
export function subscribeOrderEvents(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
