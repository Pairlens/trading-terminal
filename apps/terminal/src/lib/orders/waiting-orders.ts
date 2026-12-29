// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What "cancel waiting orders" means.
 *
 * The orders of one account on one pair that wait at a price of their own. A
 * stop loss waits too, and it is the one thing a key pressed in a hurry must
 * not take away: whatever has a trigger price stays, and so does the other half
 * of a pair with a stop loss in it.
 *
 * An exchange tells us about a new order a moment after it took it. A key that
 * cancels is pressed in that moment, so what was just sent is known here from
 * the start.
 */
import type { OrderEvent } from '@/stores/order-events-store'

export type On = { market: string; pair: string; accountId: string }

const rests = ({ status }: OrderEvent) =>
  status === 'live' || status === 'partially_filled'

export function waitingOrders(
  events: ReadonlyArray<OrderEvent>,
  { market, pair, accountId }: On,
): { toCancel: Array<OrderEvent>; staying: number } {
  const open = events.filter((order) => {
    const by = order.account
    return (
      rests(order) &&
      order.market === market &&
      order.pair === pair &&
      by !== undefined &&
      ('walletId' in by ? by.walletId : by.credentialId) === accountId
    )
  })
  const toCancel = open.filter(
    (order) => !order.triggerOrder && !order.pairedWithStop,
  )
  return { toCancel, staying: open.length - toCancel.length }
}

/** Long enough for any exchange to have told us about it. */
const NEWS_MS = 60_000

type Sent = On & { at: number; answer: Promise<string | null> }
let sent: Array<Sent> = []

/** Keeps an order that is going out in mind until the exchange tells of it. */
export function followSent<
  TResult extends { success: boolean; orderId?: string },
>(on: On, result: Promise<TResult>): Promise<TResult> {
  sent.push({
    ...on,
    at: Date.now(),
    answer: result.then(
      ({ success, orderId }) => (success ? (orderId ?? null) : null),
      () => null,
    ),
  })
  return result
}

/**
 * What was just sent and still waits, once the exchange has given it a number.
 * Null when nothing was, so that nobody has to wait to hear that.
 */
export function justSent(
  { market, pair, accountId }: On,
  known: () => ReadonlyArray<OrderEvent>,
): Promise<Array<string>> | null {
  const from = Date.now() - NEWS_MS
  sent = sent.filter(({ at }) => at > from)
  const mine = sent.filter(
    (order) =>
      order.market === market &&
      order.pair === pair &&
      order.accountId === accountId,
  )
  if (mine.length === 0) return null
  return Promise.all(mine.map(({ answer }) => answer)).then((ids) =>
    ids.filter((id): id is string => {
      if (id === null) return false
      const event = known().find(({ orderId }) => orderId === id)
      return event === undefined || rests(event)
    }),
  )
}
